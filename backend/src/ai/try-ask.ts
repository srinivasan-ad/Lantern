// Ask a question about an indexed repo: `npm run try:ask -w backend -- express "how are templates rendered?"`
// search → graph expansion (only if search found just examples/tests) → build prompt → stream the answer.
// The exact prompt is saved to .lantern/<repo>/last-prompt.txt so you can read it.
// Turn the graph off to compare (PowerShell): $env:LANTERN_GRAPH="off"; npm run try:ask ...   (back on: Remove-Item Env:LANTERN_GRAPH)
import "dotenv/config";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { repoStoreDir } from "../store/indexStore";
import { getIndex, prepareAnswer } from "./pipeline";
import { generateStream } from "./llm";
import { checkCitations } from "./citations";

const repoName = process.argv[2];
const question = process.argv.slice(3).join(" ");
if (!repoName || !question) {
  console.error('Usage: npm run try:ask -w backend -- <repoName> "<question>"');
  process.exit(1);
}

let index;
try {
  index = await getIndex(repoName);
} catch {
  console.error(`No index found for "${repoName}". Build it first: npm run try:index -w backend -- ../repos/${repoName} 32`);
  process.exit(1);
}

const useGraph = process.env.LANTERN_GRAPH !== "off";
const p = await prepareAnswer(index, question, useGraph);

const promptFile = path.join(repoStoreDir(repoName), "last-prompt.txt");
await writeFile(promptFile, p.prompt);

const line = (r: { score: number; chunk: { filePath: string; startLine: number; endLine: number; name: string } }) =>
  `${r.score.toFixed(3)}  ${r.chunk.filePath}:${r.chunk.startLine}-${r.chunk.endLine}  (${r.chunk.name})`;

console.log(`\n❓ ${question}\n`);
console.log(`🔎 Search: ${p.searchMs} ms. Using:`);
p.results.forEach((r, i) => console.log(`   [${i + 1}] ${line(r)}`));
if (p.graph === "off") {
  console.log("🕸  Graph: off (LANTERN_GRAPH=off)");
} else if (p.graph === "not-needed") {
  console.log("🕸  Graph: not needed (search found core library code)");
} else {
  console.log(`🕸  Graph (${p.graphMs} ms): added ${p.extra.length}, over budget ${p.skipped.length}`);
  p.extra.forEach((r, i) => console.log(`   [${p.results.length + i + 1}] ${line(r)}  ← ${r.reason}`));
  p.skipped.forEach((r) => console.log(`   skip  ${line(r)}  ← ${r.reason}`));
}
if (p.onlyExamples) {
  console.log("⚠  No core library code matched this question. The answer is based on example/test code only.");
}
console.log(`📝 Prompt: ${p.prompt.length} chars (~${Math.round(p.prompt.length / 4)} tokens), saved to ${promptFile}`);

console.log(`\n🏮 Answer:\n`);
const t = Date.now();
let firstTokenMs = 0;
let answer = "";
for await (const piece of generateStream(p.prompt)) {
  if (answer === "") firstTokenMs = Date.now() - t;
  answer += piece;
  process.stdout.write(piece);
}
console.log(`\n\n⏱  First words after ${(firstTokenMs / 1000).toFixed(1)} s, full answer in ${((Date.now() - t) / 1000).toFixed(1)} s`);

const check = checkCitations(answer, p.allResults);
if (check.total === 0) {
  console.log("⚠  The answer has no citations.");
} else if (check.problems.length === 0) {
  console.log(`✅ All ${check.total} citations point to code that was in the prompt.`);
} else {
  console.log(`⚠  ${check.problems.length} of ${check.total} citations are wrong:`);
  check.problems.forEach((c) => console.log(`   ${c.citation}  ${c.problem}`));
}
