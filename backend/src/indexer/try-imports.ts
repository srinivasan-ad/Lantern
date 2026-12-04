// See what a file imports: `npm run try:imports -w backend -- ../repos/express/lib/application.js`
import { readFile } from "node:fs/promises";
import { parseSource } from "./parser";
import { findImports } from "./graph";

const file = process.argv[2];
if (!file) {
  console.error("Usage: npm run try:imports -w backend -- <file>");
  process.exit(1);
}

const imports = findImports(await parseSource(file, await readFile(file, "utf8")));
console.log(`${file} imports ${imports.length} modules:\n`);
for (const spec of imports) {
  const kind = spec.startsWith(".") ? "local file" : "package";
  console.log(`  ${spec.padEnd(28)} (${kind})`);
}
