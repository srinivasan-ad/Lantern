// Turns every chunk into an embedding so we can search by meaning.
import type { Chunk } from "./chunker";
import { embed , embedMany } from "../ai/llm";
export type EmbeddedChunk = Chunk & {
  vector: number[];
};

function textForEmbedding(chunk: Chunk): string {
  return `search_document: ${chunk.filePath}\n${chunk.kind} ${chunk.name}\n\n${chunk.text}`;
}

export async function embedChunks(
  chunks: Chunk[],
  onProgress?: (done: number, total: number) => void,
): Promise<EmbeddedChunk[]> {
  const embeddedChunks : EmbeddedChunk[] = [];
  for(let i = 0 ; i < chunks.length ; i++){
        const vector = await embed(textForEmbedding(chunks[i]));
        const newChunk = {...chunks[i],vector};
        embeddedChunks.push(newChunk);
        onProgress?.(i+1 , chunks.length);
  }
  return embeddedChunks;
}

export async function embedChunkBatched(chunks: Chunk[],
  BATCH_SIZE : number,
  onProgress?: (done: number, total: number ) => void) : Promise<EmbeddedChunk[]>
  
  {
      const embeddedChunks : EmbeddedChunk[] = [];
  for(let i = 0 ; i < chunks.length ; i+= BATCH_SIZE){
    const batch = chunks.slice(i,i+BATCH_SIZE);
    const texts = batch.map(textForEmbedding);

        const vectors = await embedMany(texts);
        if (vectors.length !== batch.length) {
  throw new Error(`Expected ${batch.length} vectors, got ${vectors.length}`);
}
        for(let j = 0 ; j < batch.length ; j++)
        {
          const newChunk = {...batch[j],vector : vectors[j]};
          embeddedChunks.push(newChunk);

        }
        onProgress?.(i+batch.length , chunks.length);
  }
  return embeddedChunks;
  }
