// Search an indexed repo: `npm run try:search -w backend -- express "how are errors handled?"`
import "dotenv/config";
import { loadIndex } from "../store/indexStore";
import { searchChunks } from "./search";

const repoName = process.argv[2];
const question = process.argv.slice(3).join(" ");
if (!repoName || !question) {
  console.error('Usage: npm run try:search -w backend -- <repoName> "<question>"');
  process.exit(1);
}

let index;
try {
  index = await loadIndex(repoName);
} catch {
  console.error(`No index found for "${repoName}". Build it first: npm run try:index -w backend -- ../repos/${repoName} 32`);
  process.exit(1);
}

const started = Date.now();
const results = await searchChunks(question, index.chunks, 5);
console.log(`\n"${question}"  (${index.chunks.length} chunks searched in ${Date.now() - started} ms)\n`);

results.forEach((r, i) => {
  const c = r.chunk;
  console.log(`${i + 1}. ${r.score.toFixed(3)}  [${c.kind}] ${c.name}`);
  console.log(`   ${c.filePath}:${c.startLine}-${c.endLine}`);
});
