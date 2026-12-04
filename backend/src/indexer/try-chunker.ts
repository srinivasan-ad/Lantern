// Chunk a whole repo: `npm run try:chunker -w backend -- <path-to-repo>`
import { readFile } from "node:fs/promises";
import path from "node:path";
import { walkRepo } from "./walker";
import { parseSource } from "./parser";
import { chunkFile, type Chunk } from "./chunker";

const repo = process.argv[2];
if (!repo) {
  console.error("Usage: npm run try:chunker -w backend -- <path-to-repo>");
  process.exit(1);
}

const started = Date.now();
const files = await walkRepo(repo);
const all: Chunk[] = [];

for (const file of files) {
  const source = await readFile(path.join(repo, file.path), "utf8");
  const root = await parseSource(file.path, source);
  all.push(...chunkFile(file.path, root));
}

console.log(`${all.length} chunks from ${files.length} files in ${Date.now() - started} ms\n`);
for (const c of all.slice(0, 20)) {
  console.log(`  [${c.kind}] ${c.name}  ${c.filePath}:${c.startLine}-${c.endLine}`);
}
if (all.length > 20) console.log(`  ...and ${all.length - 20} more`);

const counts = all.reduce<Record<string, number>>((acc, c) => ((acc[c.kind] = (acc[c.kind] ?? 0) + 1), acc), {});
console.log("\nBy kind:", counts);
