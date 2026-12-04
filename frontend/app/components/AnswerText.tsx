// Renders the model's answer: paragraphs, **bold**, `code`, and citations like (lib/view.js:133-159)
// turned into buttons that open the code viewer.
import type { ReactNode } from "react";

export type Citation = { path: string; start: number; end: number };

const TOKEN = /\(([^()\s:]+):(\d+)(?:-(\d+))?\)|\*\*([^*]+)\*\*|`([^`]+)`/g;

function renderLine(line: string, onCite: (c: Citation) => void, bad: Set<string>, key: number): ReactNode[] {
  const parts: ReactNode[] = [];
  let last = 0;
  const matches = [...line.matchAll(TOKEN)];
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    const at = m.index ?? 0;
    if (at > last) parts.push(line.slice(last, at));

    if (m[1]) {
      const c: Citation = { path: m[1], start: Number(m[2]), end: m[3] ? Number(m[3]) : Number(m[2]) };
      const isBad = bad.has(m[0]);
      const label = `${c.path.split("/").pop()}:${c.start}${c.end !== c.start ? `-${c.end}` : ""}`;
      parts.push(
        <button
          key={`${key}-${i}`}
          type="button"
          onClick={() => onCite(c)}
          title={isBad ? `${c.path}: not in the code Lantern was given` : c.path}
          className={`mx-0.5 rounded border px-1 py-px font-mono text-xs ${
            isBad ? "border-dashed border-zinc-400 text-zinc-400 line-through" : "border-zinc-300 text-zinc-700 hover:border-zinc-900 hover:text-zinc-900"
          }`}
        >
          {label}
        </button>,
      );
    } else if (m[4]) {
      parts.push(<strong key={`${key}-${i}`}>{m[4]}</strong>);
    } else if (m[5]) {
      parts.push(
        <code key={`${key}-${i}`} className="rounded bg-zinc-100 px-1 font-mono text-[0.85em]">
          {m[5]}
        </code>,
      );
    }
    last = at + m[0].length;
  }
  if (last < line.length) parts.push(line.slice(last));
  return parts;
}

export function AnswerText({ text, onCite, badCitations }: { text: string; onCite: (c: Citation) => void; badCitations: Set<string> }) {
  const lines = text.split("\n");
  return (
    <div className="space-y-1.5 leading-relaxed">
      {lines.map((line, i) => {
        if (line.trim() === "") return <div key={i} className="h-1" />;
        if (line.startsWith("### ")) {
          return (
            <p key={i} className="pt-2 font-semibold">
              {renderLine(line.slice(4), onCite, badCitations, i)}
            </p>
          );
        }
        const indent = line.length - line.trimStart().length;
        return (
          <p key={i} style={{ paddingLeft: `${indent * 0.4}rem` }}>
            {renderLine(line.trimStart(), onCite, badCitations, i)}
          </p>
        );
      })}
    </div>
  );
}
