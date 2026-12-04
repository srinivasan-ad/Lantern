// See the AST of any file: `npm run try:ast -w backend -- <file> [maxDepth]`
import { readFile } from "node:fs/promises";
import type { Node } from "web-tree-sitter";
import { parseSource } from "./parser";

const file = process.argv[2];
const maxDepth = Number(process.argv[3] ?? 3);
if (!file) {
  console.error("Usage: npm run try:ast -w backend -- <file> [maxDepth]");
  process.exit(1);
}

function print(node: Node, depth: number) {
  if (depth > maxDepth) return;
  const lines = `L${node.startPosition.row + 1}-${node.endPosition.row + 1}`;
  const preview = node.namedChildCount === 0 ? `  "${node.text.slice(0, 40)}"` : "";
  console.log(`${"  ".repeat(depth)}${node.type}  (${lines})${preview}`);
  for (const child of node.namedChildren) print(child, depth + 1);
}

const source = await readFile(file, "utf8");
print(await parseSource(file, source), 0);
