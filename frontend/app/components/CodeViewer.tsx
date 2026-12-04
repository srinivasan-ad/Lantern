"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { fetchFile } from "../lib/api";
import type { Citation } from "./AnswerText";
import { highlightLines } from "./highlight";

export function CodeViewer({ repo, target, onClose }: { repo: string; target: Citation | null; onClose: () => void }) {
  const [content, setContent] = useState("");
  const [error, setError] = useState("");
  const [loadedPath, setLoadedPath] = useState("");
  const firstHighlighted = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!target || target.path === loadedPath) return;
    let cancelled = false;
    setError("");
    fetchFile(repo, target.path)
      .then((text) => {
        if (cancelled) return;
        setContent(text);
        setLoadedPath(target.path);
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [repo, target, loadedPath]);

  const lines = useMemo(() => content.split(/\r?\n/), [content]);
  const colored = useMemo(() => highlightLines(lines), [lines]);

  useEffect(() => {
    firstHighlighted.current?.scrollIntoView({ block: "center" });
  }, [target, content]);

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-20 shrink-0 items-center justify-between gap-3 bg-zinc-900 px-5 text-white">
        {target ? (
          <p className="truncate font-mono text-sm">
            {target.path}
            <span className="text-zinc-400">
              {" "}
              : {target.start}
              {target.end !== target.start ? `-${target.end}` : ""}
            </span>
          </p>
        ) : (
          <p className="text-sm text-zinc-300">Code</p>
        )}
        <button type="button" onClick={onClose} className="rounded border border-zinc-600 px-2 py-1 text-sm lg:hidden">
          Close
        </button>
      </div>

      {!target ? (
        <p className="p-6 text-sm text-zinc-600">Click a citation in an answer to see the code here.</p>
      ) : error ? (
        <p className="p-4 text-sm text-red-700">{error}</p>
      ) : (
        <div className="flex-1 overflow-auto py-2 font-mono text-[13px] leading-5 text-zinc-700">
          {loadedPath === target.path &&
            lines.map((_, i) => {
              const n = i + 1;
              const on = n >= target.start && n <= target.end;
              return (
                <div key={n} ref={n === target.start ? firstHighlighted : undefined} className={`flex ${on ? "bg-zinc-100" : ""}`}>
                  <span className={`w-12 shrink-0 select-none pr-3 text-right ${on ? "text-zinc-900" : "text-zinc-400"}`}>{n}</span>
                  <span className={`whitespace-pre border-l-2 pl-2 pr-4 ${on ? "border-zinc-900" : "border-transparent"}`}>{colored[i]}</span>
                </div>
              );
            })}
        </div>
      )}
    </div>
  );
}
