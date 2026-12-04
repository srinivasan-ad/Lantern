// Playground: `npm run try:walker -w backend -- <path-to-repo>`
import { walkRepo } from "./walker";

const target = process.argv[2];
if (!target) {
  console.error("Usage: npm run try:walker -w backend -- <path-to-repo>");
  process.exit(1);
}

const started = Date.now();
const files = await walkRepo(target);
const totalKb = files.reduce((sum, f) => sum + f.size, 0) / 1024;

console.log(`Found ${files.length} files (${totalKb.toFixed(1)} KB) in ${Date.now() - started} ms\n`);
for (const f of files.slice(0, 25)) console.log(`  ${f.path}  (${f.size} B)`);
if (files.length > 25) console.log(`  ...and ${files.length - 25} more`);

const leaked = files.filter((f) => /(^|\/)(node_modules|\.git|dist|build)\//.test(f.path));
console.log(leaked.length === 0 ? "\n✅ no ignored folders leaked in" : `\n❌ ${leaked.length} files from ignored folders leaked in`);
