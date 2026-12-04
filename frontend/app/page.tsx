"use client";

import { useEffect, useRef, useState } from "react";
import { askStream, fetchRepos, type CitationCheck, type Source } from "./lib/api";
import { AnswerText, type Citation } from "./components/AnswerText";
import { CodeViewer } from "./components/CodeViewer";

type Turn = {
  question: string;
  answer: string;
  status: "searching" | "answering" | "done" | "error";
  stopped?: boolean;
  error?: string;
  sources: Source[];
  graph?: "off" | "not-needed" | "ran";
  onlyExamples?: boolean;
  citations?: CitationCheck;
  firstTokenMs?: number;
  totalMs?: number;
};

const SUGGESTIONS = ["How are templates rendered?", "How does res.json send a JSON response?", "How does routing work?"];

export default function Home() {
  const [repos, setRepos] = useState<string[]>([]);
  const [repo, setRepo] = useState("");
  const [question, setQuestion] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [target, setTarget] = useState<Citation | null>(null);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [loadError, setLoadError] = useState("");
  const bottom = useRef<HTMLDivElement>(null);
  const controller = useRef<AbortController | null>(null);

  const last = turns[turns.length - 1];
  const busy = last !== undefined && (last.status === "searching" || last.status === "answering");

  useEffect(() => {
    fetchRepos()
      .then((list) => {
        setRepos(list);
        if (list.length > 0) setRepo(list[0]);
      })
      .catch(() => setLoadError("Could not reach the backend. Is it running on port 4000?"));
  }, []);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [turns]);

  function updateLast(change: (t: Turn) => Turn) {
    setTurns((prev) => [...prev.slice(0, -1), change(prev[prev.length - 1])]);
  }

  function openCode(c: Citation) {
    setTarget(c);
    setViewerOpen(true);
  }

  async function ask(text: string) {
    const q = text.trim();
    if (!q || busy || !repo) return;
    setQuestion("");
    setTurns((prev) => [...prev, { question: q, answer: "", status: "searching", sources: [] }]);

    const c = new AbortController();
    controller.current = c;
    try {
      await askStream(
        repo,
        q,
        (event) => {
          if (event.type === "sources") {
            updateLast((t) => ({ ...t, status: "answering", sources: event.sources, graph: event.graph, onlyExamples: event.onlyExamples }));
          } else if (event.type === "token") {
            updateLast((t) => ({ ...t, answer: t.answer + event.text }));
          } else if (event.type === "done") {
            updateLast((t) => ({ ...t, status: "done", citations: event.citations, firstTokenMs: event.firstTokenMs, totalMs: event.totalMs }));
          } else if (event.type === "error") {
            updateLast((t) => ({ ...t, status: "error", error: event.error }));
          }
        },
        c.signal,
      );
    } catch (err) {
      if (c.signal.aborted) {
        updateLast((t) => ({ ...t, status: "done", stopped: true }));
        return;
      }
      updateLast((t) => ({ ...t, status: "error", error: err instanceof Error ? err.message : "Request failed" }));
    } finally {
      controller.current = null;
    }
  }

  function stop() {
    controller.current?.abort();
  }

  function newChat() {
    setTurns([]);
    setTarget(null);
    setViewerOpen(false);
  }

  return (
    <div className="grid h-screen grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="flex min-h-0 flex-col border-r border-zinc-300">
        <header className="flex h-20 shrink-0 items-center justify-between gap-3 bg-zinc-900 px-6 text-white">
          <div className="min-w-0">
            <h1 className="text-lg font-semibold">Lantern</h1>
            <p className="truncate text-sm text-zinc-300">Ask questions about a codebase. Answers cite the exact lines.</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {turns.length > 0 && !busy && (
              <button type="button" onClick={newChat} className="rounded border border-zinc-600 px-2 py-1 text-sm hover:border-zinc-300">
                New chat
              </button>
            )}
            {repos.length > 0 && (
              <select
                value={repo}
                onChange={(e) => setRepo(e.target.value)}
                className="rounded border border-zinc-600 bg-zinc-800 px-2 py-1 text-sm text-white"
                aria-label="Repository"
              >
                {repos.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            )}
          </div>
        </header>

        <main className="min-h-0 flex-1 overflow-y-auto px-6 py-6">
          {loadError && <p className="text-sm text-red-700">{loadError}</p>}

          {turns.length === 0 && !loadError && (
            <div className="max-w-xl space-y-5">
              <div className="space-y-2 text-sm leading-relaxed text-zinc-700">
                <p>
                  Lantern searches <strong>{repo || "the indexed repo"}</strong> for the code that matches your question and answers
                  with citations like{" "}
                  <span className="rounded border border-zinc-300 px-1 py-px font-mono text-xs">view.js:133-159</span>.
                </p>
                <p>Click a citation to open that code. Every citation is checked, and ones that point to code Lantern wasn&apos;t given are crossed out.</p>
              </div>
              <div className="space-y-2">
                <p className="text-sm text-zinc-600">Try one of these:</p>
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => ask(s)}
                    className="block rounded border border-zinc-300 px-3 py-2 text-left text-sm hover:border-zinc-900"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-10">
            {turns.map((t, i) => (
              <section key={i} className="space-y-3">
                <p className="whitespace-pre-wrap rounded-r border-l-4 border-zinc-900 bg-zinc-100 px-4 py-3 font-medium">{t.question}</p>

                {t.status === "searching" && <p className="text-sm text-zinc-600">Searching the code…</p>}
                {t.onlyExamples && (
                  <p className="text-sm text-zinc-600">No core library code matched. This answer is based on example or test code.</p>
                )}

                {t.answer && (
                  <AnswerText
                    text={t.answer}
                    onCite={openCode}
                    badCitations={new Set(t.citations?.problems.map((p) => p.citation) ?? [])}
                  />
                )}
                {t.status === "answering" && !t.answer && <p className="text-sm text-zinc-600">Writing the answer…</p>}
                {t.status === "error" && <p className="text-sm text-red-700">{t.error}</p>}

                {t.status === "done" && (
                  <p className="text-xs text-zinc-600">
                    {t.stopped && "Stopped. "}
                    {t.citations && t.citations.total === 0 && "No citations in this answer. "}
                    {t.citations && t.citations.total > 0 && t.citations.problems.length === 0 && `All ${t.citations.total} citations checked. `}
                    {t.citations && t.citations.problems.length > 0 &&
                      `${t.citations.problems.length} of ${t.citations.total} citations point to code Lantern wasn't given (crossed out). `}
                    {t.firstTokenMs !== undefined && t.totalMs !== undefined &&
                      `First words after ${(t.firstTokenMs / 1000).toFixed(1)} s, done in ${(t.totalMs / 1000).toFixed(1)} s.`}
                  </p>
                )}

                {t.sources.length > 0 && (
                  <details className="text-sm">
                    <summary className="cursor-pointer text-zinc-600">Sources ({t.sources.length})</summary>
                    <ul className="mt-2 space-y-1">
                      {t.sources.map((s) => (
                        <li key={s.n}>
                          <button
                            type="button"
                            onClick={() => openCode({ path: s.filePath, start: s.startLine, end: s.endLine })}
                            className="text-left hover:underline"
                          >
                            <span className="font-mono text-xs text-zinc-500">[{s.n}]</span>{" "}
                            <span className="font-mono text-xs">
                              {s.filePath}:{s.startLine}-{s.endLine}
                            </span>{" "}
                            <span className="text-zinc-500">{s.name}</span>{" "}
                            <span className="font-mono text-xs text-zinc-400">{s.score.toFixed(2)}</span>
                            {s.via === "graph" && <span className="ml-1 text-xs text-zinc-500">· via graph, {s.reason}</span>}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </section>
            ))}
          </div>
          <div ref={bottom} />
        </main>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            ask(question);
          }}
          className="flex items-end gap-2 border-t border-zinc-300 bg-zinc-50 px-6 py-4"
        >
          <textarea
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                ask(question);
              }
            }}
            rows={Math.min(6, Math.max(1, question.split("\n").length))}
            placeholder={repo ? `Ask about ${repo}… (Shift+Enter for a new line)` : "Ask about the code…"}
            className="flex-1 resize-none rounded border border-zinc-300 bg-white px-3 py-2 leading-6 outline-none focus:border-zinc-900"
          />
          {busy ? (
            <button type="button" onClick={stop} className="rounded border border-zinc-900 bg-white px-4 py-2 text-sm font-medium">
              Stop
            </button>
          ) : (
            <button
              type="submit"
              disabled={!question.trim() || !repo}
              className="rounded bg-zinc-900 px-4 py-2 text-sm font-medium text-white disabled:bg-zinc-300"
            >
              Ask
            </button>
          )}
        </form>
      </div>

      <aside className={`min-h-0 bg-white ${viewerOpen ? "fixed inset-0 z-20" : "hidden"} lg:static lg:z-auto lg:block`}>
        <CodeViewer repo={repo} target={target} onClose={() => setViewerOpen(false)} />
      </aside>
    </div>
  );
}
