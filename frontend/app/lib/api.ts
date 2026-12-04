// Calls to the Lantern backend.
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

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

export type CitationCheck = {
  total: number;
  problems: { citation: string; problem: string }[];
};

/** The events of a streamed answer (see POST /api/ask in the backend). */
export type AskEvent =
  | { type: "sources"; sources: Source[]; graph: "off" | "not-needed" | "ran"; onlyExamples: boolean; searchMs: number; graphMs: number }
  | { type: "token"; text: string }
  | { type: "done"; firstTokenMs: number; totalMs: number; citations: CitationCheck }
  | { type: "error"; error: string };

export async function fetchRepos(): Promise<string[]> {
  const res = await fetch(`${API_URL}/api/repos`);
  if (!res.ok) throw new Error("Could not load repos");
  const data = await res.json();
  return data.repos;
}

export async function fetchFile(repo: string, path: string): Promise<string> {
  const res = await fetch(`${API_URL}/api/file?repo=${encodeURIComponent(repo)}&path=${encodeURIComponent(path)}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? "Could not load file");
  return data.content;
}

/** Asks a question and calls onEvent for every streamed event. NDJSON, so an unfinished last line waits for the next read. */
export async function askStream(
  repo: string,
  question: string,
  onEvent: (event: AskEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const res = await fetch(`${API_URL}/api/ask`, {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ repo, question }),
  });
  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error ?? `Request failed (${res.status})`);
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
      onEvent(JSON.parse(lines[i]) as AskEvent);
    }
  }
}
