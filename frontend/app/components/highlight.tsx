// Tiny JS/TS highlighter for the code viewer, no packages. Colors comments, strings, numbers and keywords.
// Not a real parser, it just has to look right.
import type { ReactNode } from "react";

const KEYWORDS = new Set([
  "var", "let", "const", "function", "return", "if", "else", "for", "while", "do", "switch", "case", "break",
  "continue", "new", "this", "class", "extends", "super", "import", "export", "from", "default", "async", "await",
  "try", "catch", "finally", "throw", "typeof", "instanceof", "in", "of", "delete", "void", "null", "undefined",
  "true", "false", "type", "interface", "enum", "implements", "public", "private", "protected", "readonly", "static",
  "yield", "as",
]);

const TOKEN = /(\/\/.*$)|(\/\*)|('(?:\\.|[^'\\])*'?|"(?:\\.|[^"\\])*"?|`(?:\\.|[^`\\])*`?)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_$][\w$]*)/g;

const COMMENT = "text-zinc-400 italic";
const STRING = "text-emerald-700";
const NUMBER = "text-amber-700";
const KEYWORD = "font-semibold text-zinc-950";

function highlightLine(line: string, inBlock: boolean): { parts: ReactNode[]; inBlock: boolean } {
  const parts: ReactNode[] = [];
  let rest = line;
  let k = 0;

  if (inBlock) {
    const end = rest.indexOf("*/");
    if (end === -1) return { parts: [<span key={k} className={COMMENT}>{rest}</span>], inBlock: true };
    parts.push(<span key={k++} className={COMMENT}>{rest.slice(0, end + 2)}</span>);
    rest = rest.slice(end + 2);
  }

  let last = 0;
  TOKEN.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TOKEN.exec(rest)) !== null) {
    if (m.index > last) parts.push(rest.slice(last, m.index));
    if (m[1]) {
      parts.push(<span key={k++} className={COMMENT}>{m[1]}</span>);
    } else if (m[2]) {
      const end = rest.indexOf("*/", m.index + 2);
      if (end === -1) {
        parts.push(<span key={k++} className={COMMENT}>{rest.slice(m.index)}</span>);
        return { parts, inBlock: true };
      }
      parts.push(<span key={k++} className={COMMENT}>{rest.slice(m.index, end + 2)}</span>);
      TOKEN.lastIndex = end + 2;
      last = end + 2;
      continue;
    } else if (m[3]) {
      parts.push(<span key={k++} className={STRING}>{m[3]}</span>);
    } else if (m[4]) {
      parts.push(<span key={k++} className={NUMBER}>{m[4]}</span>);
    } else if (m[5]) {
      parts.push(KEYWORDS.has(m[5]) ? <span key={k++} className={KEYWORD}>{m[5]}</span> : m[5]);
    }
    last = m.index + m[0].length;
  }
  if (last < rest.length) parts.push(rest.slice(last));
  return { parts, inBlock: false };
}

/** Highlight a whole file, line by line, carrying open block comments from one line to the next. */
export function highlightLines(lines: string[]): ReactNode[][] {
  const result: ReactNode[][] = [];
  let inBlock = false;
  for (let i = 0; i < lines.length; i++) {
    const h = highlightLine(lines[i], inBlock);
    result.push(h.parts);
    inBlock = h.inBlock;
  }
  return result;
}
