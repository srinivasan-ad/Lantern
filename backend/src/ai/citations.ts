// Checks the model's citations after the answer is written. Whether a file was in the prompt and whether
// the lines are inside the code we showed are facts, so check them in code instead of trusting the model.
import type { SearchResult } from "../retrieval/search";

export type CitationProblem = { citation: string; problem: string };

/**
 * Finds every (file:start-end) citation and checks it against the chunks that were in the prompt.
 * Catches invented files and out-of-range lines. Can't catch a wrong line that's still inside a shown chunk.
 */
export function checkCitations(answer: string, results: SearchResult[]): { total: number; problems: CitationProblem[] } {
  const problems: CitationProblem[] = [];
  const pattern = /\(([^()\s:]+):(\d+)(?:-(\d+))?\)/g;
  const matches = [...answer.matchAll(pattern)];

  for (let i = 0; i < matches.length; i++) {
    const citation = matches[i][0];
    const file = matches[i][1];
    const start = Number(matches[i][2]);
    const end = matches[i][3] ? Number(matches[i][3]) : start;

    let fileShown = false;
    let linesShown = false;
    for (let j = 0; j < results.length; j++) {
      const c = results[j].chunk;
      if (c.filePath !== file) continue;
      fileShown = true;
      if (start >= c.startLine && end <= c.endLine) linesShown = true;
    }

    if (!fileShown) problems.push({ citation, problem: "this file was not in the prompt (invented or wrong path)" });
    else if (!linesShown) problems.push({ citation, problem: "these lines are outside the code that was shown" });
  }
  return { total: matches.length, problems };
}
