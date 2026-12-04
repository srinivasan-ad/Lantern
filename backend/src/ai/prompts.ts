// Builds the prompt: rules + retrieved code + question. The model remembers nothing between requests.
import type { SearchResult } from "../retrieval/search";

function instructions(exampleFile: string, start: number, end: number): string {
  const whole = `(${exampleFile}:${start}-${end})`;
  const narrow = `(${exampleFile}:${start}-${Math.min(start + 1, end)})`;
  return `You are Lantern, an assistant that explains codebases to developers.

Rules:
- Answer the question using ONLY the code provided below. Do not rely on outside knowledge of this project.
- Each line of code below starts with its line number. Cite files and lines exactly as shown, either the whole
  chunk like ${whole} or a narrower range like ${narrow}. Copy the file path exactly as it appears in the header.
  Never invent file names, functions, or line numbers. If something is called but its code is not shown,
  name it and say its code was not provided.
- Explain how the pieces connect: what calls what, and in what order.
- Code under examples/ or test/ is example or test code, not the core library. Say so when you use it,
  and keep it separate from the main explanation.
- If the code below is not enough to answer fully, say clearly what is missing instead of guessing.
  If none of the code actually implements what the question asks about (for example, it is only example or
  test code, or only code that calls it), say that in your FIRST sentence.
- Every point must have a citation. If you cannot cite something from the code below, leave it out.
- Be concise: at most 6 short points, and no summary that repeats them.
- End every point with its citation in parentheses, e.g. ${whole}.`;
}

/** True for code that isn't part of the library itself: examples and tests. */
export function isExampleOrTest(filePath: string): boolean {
  return filePath.startsWith("examples/") || filePath.startsWith("test/");
}

function withLineNumbers(text: string, startLine: number): string {
  const lines = text.split("\n");
  const width = String(startLine + lines.length - 1).length;
  const numbered: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim() === "") continue;
    numbered.push(`${String(startLine + i).padStart(width)}| ${lines[i]}`);
  }
  return numbered.join("\n");
}

function formatChunk(result: SearchResult & { reason?: string }, position: number): string {
  const c = result.chunk;
  const label = c.filePath.startsWith("examples/") ? "  ⚠ EXAMPLE CODE, not part of the library"
    : c.filePath.startsWith("test/") ? "  ⚠ TEST CODE, not part of the library"
    : "";
  const related = result.reason ? `  (related: ${result.reason})` : "";
  const header = `[${position}] ${c.filePath}:${c.startLine}-${c.endLine} (${c.kind} ${c.name})${label}${related}`;
  return `${header}\n\`\`\`\n${withLineNumbers(c.text, c.startLine)}\n\`\`\``;
}

/** Question + results → one prompt. The question goes last, closest to where the model starts writing. */
export function buildPrompt(question: string, results: (SearchResult & { reason?: string })[]): string {
  const context = results.length > 0
    ? results.map((r, i) => formatChunk(r, i + 1)).join("\n\n")
    : "(No relevant code was found.)";

  const onlyExamples = results.length > 0 && results.every((r) => isExampleOrTest(r.chunk.filePath));
  const note = onlyExamples
    ? "NOTE: All code below is example or test code. No core library code matched this question.\nSay this in your first sentence.\n\n"
    : "";

  const first = results[0]?.chunk;
  const rules = first ? instructions(first.filePath, first.startLine, first.endLine) : instructions("lib/view.js", 133, 159);

  return `${rules}

### Code

${note}${context}

### Question

${question}

### Answer
`;
}
