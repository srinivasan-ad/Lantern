// Question pipeline shared by try:ask and the server: search → graph (if needed) → prompt.
// Generating is left to the caller, so the script can print the answer and the server can stream it.
import { loadIndex, type RepoIndex } from "../store/indexStore";
import { searchChunks, type SearchResult } from "../retrieval/search";
import { expandWithGraph, type GraphResult } from "../retrieval/expand";
import { buildGraph } from "../indexer/graph";
import { walkRepo } from "../indexer/walker";
import { buildPrompt, isExampleOrTest } from "./prompts";
import { embed } from "./llm";

export type PreparedAnswer = {
  results: SearchResult[];
  extra: GraphResult[];
  skipped: GraphResult[];
  graph: "off" | "not-needed" | "ran";
  allResults: (SearchResult & { reason?: string })[];
  onlyExamples: boolean;
  prompt: string;
  searchMs: number;
  graphMs: number;
};

const cache = new Map<string, RepoIndex>();

/** Load a repo's index (cached). Builds the dependency graph if an older index has none. Throws if not indexed. */
export async function getIndex(repoName: string): Promise<RepoIndex> {
  const cached = cache.get(repoName);
  if (cached) return cached;
  const index = await loadIndex(repoName);
  if (!index.graph) {
    index.graph = await buildGraph(index.repoPath, await walkRepo(index.repoPath));
  }
  cache.set(repoName, index);
  return index;
}

export async function prepareAnswer(index: RepoIndex, question: string, useGraph = true): Promise<PreparedAnswer> {
  let t = Date.now();
  const results = await searchChunks(question, index.chunks, 5);
  const searchMs = Date.now() - t;

  let onlyExamples = results.length > 0;
  for (let i = 0; i < results.length; i++) {
    if (!isExampleOrTest(results[i].chunk.filePath)) onlyExamples = false;
  }

  let extra: GraphResult[] = [];
  let skipped: GraphResult[] = [];
  let graph: PreparedAnswer["graph"] = "off";
  t = Date.now();
  if (useGraph && !onlyExamples) {
    graph = "not-needed";
  } else if (useGraph && index.graph) {
    const questionVector = await embed("search_query: " + question);
    const expansion = expandWithGraph(results, index.chunks, index.graph, questionVector);
    extra = expansion.added;
    skipped = expansion.skipped;
    graph = "ran";
  }
  const graphMs = Date.now() - t;

  const allResults = [...results, ...extra];
  let stillOnlyExamples = allResults.length > 0;
  for (let i = 0; i < allResults.length; i++) {
    if (!isExampleOrTest(allResults[i].chunk.filePath)) stillOnlyExamples = false;
  }

  return {
    results,
    extra,
    skipped,
    graph,
    allResults,
    onlyExamples: stillOnlyExamples,
    prompt: buildPrompt(question, allResults),
    searchMs,
    graphMs,
  };
}
