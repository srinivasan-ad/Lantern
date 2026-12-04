// Finds the chunks whose meaning is closest to a question.
import { embed } from "../ai/llm";
import type { EmbeddedChunk } from "../indexer/embedder";
import { cosineSimilarity } from "./similarity";
export type SearchResult = {
  chunk: EmbeddedChunk;
  score: number;
};

const TEST_PENALTY = 0.9;
export async function searchChunks(
  question: string,
  chunks: EmbeddedChunk[],
  topK = 5,
): Promise<SearchResult[]> {
  const searchResults : SearchResult[] = []; 
  const finSearchResults : SearchResult[] = [];
  const tracker = new Set<string>;
  const questionVector = await embed("search_query: " + question);
  for(let i = 0 ; i < chunks.length ; i++)
  {
    if(chunks[i].filePath.startsWith("test/"))
     searchResults.push({ chunk : chunks[i], score: cosineSimilarity(questionVector, chunks[i].vector) * TEST_PENALTY })
    else
        searchResults.push({ chunk : chunks[i], score: cosineSimilarity(questionVector, chunks[i].vector) })
  }

  searchResults.sort((x, y) => y.score - x.score)
  for(let j = 0 ; j < searchResults.length ; j++)
  {
    if(finSearchResults.length === topK) break;
    if(!tracker.has(searchResults[j].chunk.text))
    {
      finSearchResults.push(searchResults[j]);
      tracker.add(searchResults[j].chunk.text);
  
    }
  }
  return finSearchResults;
}
