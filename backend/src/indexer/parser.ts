// Tree-sitter setup: turns source code into an AST.
import { Parser, Language, type Node } from "web-tree-sitter";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);

const GRAMMAR_FILES = {
  javascript: "tree-sitter-javascript/tree-sitter-javascript.wasm",
  typescript: "tree-sitter-typescript/tree-sitter-typescript.wasm",
  tsx: "tree-sitter-typescript/tree-sitter-tsx.wasm",
} as const;

type GrammarName = keyof typeof GRAMMAR_FILES;

const EXTENSION_TO_GRAMMAR: Record<string, GrammarName> = {
  ".js": "javascript",
  ".jsx": "javascript",
  ".mjs": "javascript",
  ".cjs": "javascript",
  ".ts": "typescript",
  ".tsx": "tsx",
};

let parser: Parser | null = null;
const languages = new Map<GrammarName, Language>();

async function getParser(): Promise<Parser> {
  if (parser) return parser;
  await Parser.init();
  parser = new Parser();
  return parser;
}

async function getLanguage(name: GrammarName): Promise<Language> {
  const cached = languages.get(name);
  if (cached) return cached;
  const language = await Language.load(require.resolve(GRAMMAR_FILES[name]));
  languages.set(name, language);
  return language;
}

/** Parse a file's source code and return the root node of its AST. */
export async function parseSource(filePath: string, source: string): Promise<Node> {
  const grammar = EXTENSION_TO_GRAMMAR[path.extname(filePath)];
  if (!grammar) {
    throw new Error(`No grammar for file type: ${filePath}`);
  }

  const p = await getParser();
  p.setLanguage(await getLanguage(grammar));

  const tree = p.parse(source);
  if (!tree) {
    throw new Error(`Failed to parse: ${filePath}`);
  }
  return tree.rootNode;
}
