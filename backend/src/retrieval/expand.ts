// Graph expansion. Search finds code that sounds like the question but misses files connected to it,
// e.g. "how does routing work?" finds the handlers in route-separation/user.js, but the routes live in
// route-separation/index.js, which imports user.js. A 1-hop BFS over the import graph finds it.
import type { EmbeddedChunk } from "../indexer/embedder";
import type { DependencyGraph } from "../indexer/graph";
import type { SearchResult } from "./search";
import { cosineSimilarity } from "./similarity";
import { isExampleOrTest } from "../ai/prompts";

const MAX_HOPS = 1;
const MAX_EXTRA = 5;

/** A chunk added through the graph, plus why it was added. */
export type GraphResult = SearchResult & { reason: string };

/** What got added, what did not fit the budget, and whether the expansion ran at all. */
export type Expansion = { ran: boolean; added: GraphResult[]; skipped: GraphResult[] };

/** 1-hop BFS from the search result files (imports + importedBy), best chunk per neighbour, top MAX_EXTRA. */
export function expandWithGraph(
  results: SearchResult[],
  chunks: EmbeddedChunk[],
  graph: DependencyGraph,
  questionVector: number[],
): Expansion {
  let onlyExamples = results.length > 0;
  for (let i = 0; i < results.length; i++) {
    if (!isExampleOrTest(results[i].chunk.filePath)) onlyExamples = false;
  }
  if (!onlyExamples) return { ran: false, added: [], skipped: [] };

  const queue: { file: string; hop: number }[] = [];
  const visited = new Set<string>();
  for (let i = 0; i < results.length; i++) {
    const file = results[i].chunk.filePath;
    if (visited.has(file)) continue;
    visited.add(file);
    queue.push({ file: file, hop: 0 });
  }

  const found: { file: string; reason: string }[] = [];
  let head = 0;
  while (head < queue.length) {
    const current = queue[head];
    head++;
    if (current.hop === MAX_HOPS) continue;

    const imports = graph.imports[current.file] ?? [];
    for (let i = 0; i < imports.length; i++) {
      const next = imports[i];
      if (visited.has(next) || next.startsWith("test/")) continue;
      visited.add(next);
      queue.push({ file: next, hop: current.hop + 1 });
      found.push({ file: next, reason: `imported by ${current.file}` });
    }

    const importedBy = graph.importedBy[current.file] ?? [];
    for (let i = 0; i < importedBy.length; i++) {
      const next = importedBy[i];
      if (visited.has(next) || next.startsWith("test/")) continue;
      visited.add(next);
      queue.push({ file: next, hop: current.hop + 1 });
      found.push({ file: next, reason: `imports ${current.file}` });
    }
  }

  const candidates: GraphResult[] = [];
  for (let i = 0; i < found.length; i++) {
    let best: EmbeddedChunk | null = null;
    let bestScore = -1;
    for (let j = 0; j < chunks.length; j++) {
      if (chunks[j].filePath !== found[i].file) continue;
      const score = cosineSimilarity(questionVector, chunks[j].vector);
      if (score > bestScore) {
        bestScore = score;
        best = chunks[j];
      }
    }
    if (best) candidates.push({ chunk: best, score: bestScore, reason: found[i].reason });
  }

  candidates.sort((a, b) => b.score - a.score);
  const added: GraphResult[] = [];
  let i = 0;
  while (i < candidates.length) {
    if (added.length === MAX_EXTRA) break;
    added.push(candidates[i]);
    i++;
  }
  const skipped = candidates.slice(i);

  return { ran: true, added, skipped };
}
