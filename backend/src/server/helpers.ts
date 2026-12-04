import type { SearchResult } from "../retrieval/search";

export function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/** One chunk the answer was based on, in the shape the UI shows under the answer. */
export type Source = {
  n: number;
  filePath: string;
  startLine: number;
  endLine: number;
  name: string;
  kind: string;
  score: number;
  via: "search" | "graph";
  reason?: string;
};

/** The chunks that were in the prompt, numbered like in the prompt ([1], [2], ...). */
export function toSources(allResults: (SearchResult & { reason?: string })[]): Source[] {
  const sources: Source[] = [];
  for (let i = 0; i < allResults.length; i++) {
    const r = allResults[i];
    sources.push({
      n: i + 1,
      filePath: r.chunk.filePath,
      startLine: r.chunk.startLine,
      endLine: r.chunk.endLine,
      name: r.chunk.name,
      kind: r.chunk.kind,
      score: Number(r.score.toFixed(3)),
      via: r.reason ? "graph" : "search",
      reason: r.reason,
    });
  }
  return sources;
}

/** Write one event of the streamed answer: a JSON object on its own line (NDJSON, the same format Ollama uses). */
export function sendEvent(res: { write: (chunk: string) => unknown }, event: object): void {
  res.write(JSON.stringify(event) + "\n");
}
