// See the dependency graph: `npm run try:graph -w backend -- ../repos/express`
import { walkRepo } from "./walker";
import { buildGraph } from "./graph";

const repoPath = process.argv[2];
if (!repoPath) {
  console.error("Usage: npm run try:graph -w backend -- <path-to-repo>");
  process.exit(1);
}

const files = await walkRepo(repoPath);
const started = Date.now();
const graph = await buildGraph(repoPath, files);
const ms = Date.now() - started;

const nodes = Object.keys(graph.imports).length;
const edges = Object.values(graph.imports).reduce((sum, list) => sum + list.length, 0);
const reverseEdges = Object.values(graph.importedBy).reduce((sum, list) => sum + list.length, 0);
console.log(`\nGraph: ${nodes} files, ${edges} edges (built in ${ms} ms)`);
console.log(edges === reverseEdges ? "✅ imports and importedBy have the same number of edges" : `❌ imports has ${edges} edges but importedBy has ${reverseEdges}`);

const sample = ["lib/application.js", "lib/utils.js", "examples/route-separation/index.js", "examples/route-separation/user.js"];
for (const file of sample) {
  if (!(file in graph.imports)) continue;
  console.log(`\n${file}`);
  console.log(`  imports:     ${JSON.stringify(graph.imports[file])}`);
  console.log(`  importedBy:  ${JSON.stringify(graph.importedBy[file] ?? [])}`);
}

const top = Object.entries(graph.importedBy)
  .sort((a, b) => b[1].length - a[1].length)
  .slice(0, 5);
console.log("\nMost imported files:");
for (const [file, by] of top) console.log(`  ${String(by.length).padStart(3)}  ${file}`);
