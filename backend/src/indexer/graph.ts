// Dependency graph: which file imports which.
import type { Node } from "web-tree-sitter";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { parseSource } from "./parser";
import type { SourceFile } from "./walker";

/** Every module path a file imports (require, import, export ... from), in file order, no duplicates. */
export function findImports(root: Node): string[] {
  const imports: string[] = [];
  const st: Node[] = [root];

  while (st.length > 0) {
    const node = st.pop()!;

    if (node.type === "call_expression" && node.childForFieldName("function")?.text === "require") {
      const args = node.childForFieldName("arguments");
      const firstArg = args?.namedChildren[0];
      if (firstArg?.type === "string") {
        const path = firstArg.namedChildren[0]?.text;
        if (path) imports.push(path);
      }
    } else if (node.type === "import_statement" || node.type === "export_statement") {
      const source = node.childForFieldName("source");
      const path = source?.namedChildren[0]?.text;
      if (path) imports.push(path);
    }

    const children = node.namedChildren;
    for (let i = children.length - 1; i >= 0; i--) {
      st.push(children[i]);
    }
  }

  return [...new Set(imports)];
}

const EXTENSIONS = [".js", ".ts", ".tsx", ".jsx", ".mjs", ".cjs"];

/**
 * Resolves an import to a file in the repo, the way Node does.
 *   "./view" from lib/application.js  → "lib/view.js"
 *   "../.." from examples/x/index.js   → "index.js"
 *   "router"                          → null (package, not a repo file)
 */
export function resolveImport(fromFile: string, spec: string, files: Set<string>): string | null {
  if (!spec.startsWith(".")) return null;

  const folder = path.posix.dirname(fromFile);
  const base = path.posix.join(folder, spec);

  const indexBase = path.posix.join(base, "index");
  const candidates = [base];
  for (const ext of EXTENSIONS) candidates.push(base + ext);
  for (const ext of EXTENSIONS) candidates.push(indexBase + ext);

  for (const candidate of candidates) {
    if (files.has(candidate)) return candidate;
  }
  return null;
}

/** The dependency graph as two adjacency lists, keyed by file path (like the walker's paths). */
export type DependencyGraph = {
  imports: Record<string, string[]>;
  importedBy: Record<string, string[]>;
};

/** Builds the imports / importedBy adjacency lists for every indexed file. */
export async function buildGraph(rootDir: string, files: SourceFile[]): Promise<DependencyGraph> {
  const imports: Record<string, string[]> = {};
  const importedBy: Record<string, string[]> = {};

  const allPaths = new Set<string>();
  for (let i = 0; i < files.length; i++) {
    allPaths.add(files[i].path);
  }

  for (let i = 0; i < files.length; i++) {
    imports[files[i].path] = [];
    importedBy[files[i].path] = [];
  }

  for (let i = 0; i < files.length; i++) {
    const from = files[i].path;
    const text = await readFile(path.join(rootDir, from), "utf8");
    const root = await parseSource(from, text);
    const specs = findImports(root);

    for (let j = 0; j < specs.length; j++) {
      const target = resolveImport(from, specs[j], allPaths);
      if (!target) continue;

      if (imports[from].includes(target)) continue;

      imports[from].push(target);
      importedBy[target].push(from);
    }
  }

  return { imports, importedBy };
}
