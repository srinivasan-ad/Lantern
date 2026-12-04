// Talks to Ollama. Config comes from backend/.env: OLLAMA_URL, OLLAMA_MODEL, OLLAMA_EMBED_MODEL

/** Send a prompt to the LLM and get its full text answer back. */
export async function generate(prompt: string): Promise<string> {
    const res = await fetch(`${process.env.OLLAMA_URL}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: process.env.OLLAMA_MODEL,
        prompt: prompt,
        stream: false,
        options: { num_ctx: 8192, temperature: 0.2 },
      }),
    });
    if (!res.ok) {
      throw new Error(
        `Ollama generate failed (${res.status}): ${await res.text()}`,
      );
    }
    const data = await res.json();
    return data.response;
  
}

/**
 * Same as generate() but yields the answer piece by piece. With stream: true, Ollama sends one JSON object
 * per line ({"response":"Rout","done":false} ...), so read the body as it arrives and split it on newlines.
 */
export async function* generateStream(prompt: string): AsyncGenerator<string> {
  const res = await fetch(`${process.env.OLLAMA_URL}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: process.env.OLLAMA_MODEL,
      prompt: prompt,
      stream: true,
      options: { num_ctx: 8192, temperature: 0.2 },
    }),
  });
  if (!res.ok || !res.body) {
    throw new Error(`Ollama generate failed (${res.status}): ${await res.text()}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";

    for (let i = 0; i < lines.length; i++) {
      if (lines[i].trim() === "") continue;
      const data = JSON.parse(lines[i]);
      if (data.error) throw new Error(`Ollama error: ${data.error}`);
      if (data.response) yield data.response;
      if (data.done) return;
    }
  }
}

/** Turn a piece of text into an embedding (a list of numbers). */
export async function embed(text: string): Promise<number[]> {
  const res = await fetch(`${process.env.OLLAMA_URL}/api/embed` , {
    method : "POST",
    body: JSON.stringify({model: process.env.OLLAMA_EMBED_MODEL , input : text})
  })
  if(!res.ok)
  {

    throw new Error(  `Ollama embed failed (${res.status}): ${await res.text()}`);
  }
  const data = await res.json();
  return data.embeddings[0];
}

export async function embedMany(texts: string[]): Promise<number[][]> {
  const res = await fetch(`${process.env.OLLAMA_URL}/api/embed` , {
    method : "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({model: process.env.OLLAMA_EMBED_MODEL , input : texts})
  })
  if(!res.ok)
  {

    throw new Error(  `Ollama embed failed (${res.status}): ${await res.text()}`);
  }
  const data = await res.json();
  return data.embeddings;
}
