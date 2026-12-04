// Quick playground: `npm run try:llm -w backend`
import "dotenv/config";
import { generate, embed } from "./llm";

const answer = await generate("Explain what a closure is in JavaScript in one sentence.");
console.log("generate():", answer);

const vector = await embed("function add(a, b) { return a + b; }");
console.log(`embed(): ${vector.length} numbers, first five:`, vector.slice(0, 5));
