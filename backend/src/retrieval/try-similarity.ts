// Check cosineSimilarity against known answers: `npm run try:similarity -w backend`
import { cosineSimilarity } from "./similarity";

const cases: { a: number[]; b: number[]; expected: number; label: string }[] = [
  { a: [1, 0], b: [1, 0], expected: 1, label: "identical" },
  { a: [1, 0], b: [0, 1], expected: 0, label: "perpendicular (unrelated)" },
  { a: [1, 0], b: [-1, 0], expected: -1, label: "opposite" },
  { a: [1, 2, 3], b: [2, 4, 6], expected: 1, label: "same direction, double length" },
  { a: [3, 4], b: [4, 3], expected: 0.96, label: "close directions" },
  { a: [0, 0], b: [1, 2], expected: 0, label: "zero vector → 0, not NaN" },
];

let failed = 0;
for (const c of cases) {
  const got = cosineSimilarity(c.a, c.b);
  const ok = Math.abs(got - c.expected) < 1e-9;
  if (!ok) failed++;
  console.log(`${ok ? "✅" : "❌"} ${c.label}: expected ${c.expected}, got ${got}`);
}

try {
  cosineSimilarity([1, 2], [1, 2, 3]);
  failed++;
  console.log("❌ different lengths: expected an error, but none was thrown");
} catch {
  console.log("✅ different lengths: threw an error");
}

console.log(failed === 0 ? "\nAll passed 🎉" : `\n${failed} failed`);
