// Build a full index for a repo: `npm run try:index -w backend -- <path-to-repo> [batchSize]`
// No batchSize → one request per chunk (the old baseline). 32 → batches of 32.
// (A plain number, not a --batch flag: PowerShell strips "--", so npm would swallow the flag.)
// walk → parse → chunk → embed → save
import "dotenv/config";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { walkRepo } from "./walker";
import { parseSource } from "./parser";
import { chunkFile, type Chunk } from "./chunker";
import { embedChunks, embedChunkBatched } from "./embedder";
import { saveIndex } from "../store/indexStore";
import { buildGraph } from "./graph";

const repoPath = process.argv[2];
if (!repoPath) {
  console.error("Usage: npm run try:index -w backend -- <path-to-repo> [batchSize]");
  process.exit(1);
}

const batchArg = process.argv[3];
const batchSize = batchArg === undefined ? null : Number(batchArg);
if (batchSize !== null && (!Number.isInteger(batchSize) || batchSize < 1)) {
  console.error(`batchSize must be a whole number of at least 1 (got "${batchArg}"), e.g. 32`);
  process.exit(1);
}
const repoName = path.basename(path.resolve(repoPath));

let t = Date.now();
const files = await walkRepo(repoPath);
const chunks: Chunk[] = [];
for (const file of files) {
  const source = await readFile(path.join(repoPath, file.path), "utf8");
  chunks.push(...chunkFile(file.path, await parseSource(file.path, source)));
}
console.log(`1/3 Chunked ${files.length} files into ${chunks.length} chunks (${Date.now() - t} ms)`);

t = Date.now();
const showProgress = (done: number, total: number) => {
  process.stdout.write(`\r2/3 Embedding (${batchSize ? `batch ${batchSize}` : "one by one"})... ${done}/${total}`);
};
const embedded = batchSize
  ? await embedChunkBatched(chunks, batchSize, showProgress)
  : await embedChunks(chunks, showProgress);
const secs = (Date.now() - t) / 1000;
console.log(`\n2/3 Embedded ${embedded.length} chunks in ${secs.toFixed(1)} s (${(embedded.length / secs).toFixed(1)} chunks/s)`);

const dims = new Set(embedded.map((c) => c.vector?.length));
if (dims.size !== 1) console.warn(`⚠️  Vectors have different lengths: ${[...dims].join(", ")}`);

t = Date.now();
const graph = await buildGraph(repoPath, files);
const edgeCount = Object.values(graph.imports).reduce((sum, list) => sum + list.length, 0);
console.log(`   Built dependency graph: ${edgeCount} import edges (${Date.now() - t} ms)`);

const file = await saveIndex({
  repoName,
  repoPath: path.resolve(repoPath),
  createdAt: new Date().toISOString(),
  embedModel: process.env.OLLAMA_EMBED_MODEL ?? "unknown",
  chunks: embedded,
  graph,
});
console.log(`3/3 Saved index → ${file}`);
