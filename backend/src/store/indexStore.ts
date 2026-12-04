// Saves and loads a repo's index (chunks + vectors) as JSON on disk.
// Location: Lantern/.lantern/<repoName>/index.json  (gitignored)
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { EmbeddedChunk } from "../indexer/embedder";
import type { DependencyGraph } from "../indexer/graph";

export type RepoIndex = {
  repoName: string;
  repoPath: string;
  createdAt: string;
  embedModel: string;
  chunks: EmbeddedChunk[];
  graph?: DependencyGraph;
};

const LANTERN_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const STORE_DIR = path.join(LANTERN_ROOT, ".lantern");

/** Folder where everything for one repo is stored: Lantern/.lantern/<repoName> */
export function repoStoreDir(repoName: string): string {
  return path.join(STORE_DIR, repoName);
}

function indexPath(repoName: string): string {
  return path.join(repoStoreDir(repoName), "index.json");
}

export async function saveIndex(index: RepoIndex): Promise<string> {
  const file = indexPath(index.repoName);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(index));
  return file;
}

export async function loadIndex(repoName: string): Promise<RepoIndex> {
  const raw = await readFile(indexPath(repoName), "utf8");
  return JSON.parse(raw) as RepoIndex;
}

/** Names of all repos that have an index on disk, e.g. ["express"]. */
export async function listIndexedRepos(): Promise<string[]> {
  if (!existsSync(STORE_DIR)) return [];
  const entries = await readdir(STORE_DIR, { withFileTypes: true });
  const names: string[] = [];
  for (let i = 0; i < entries.length; i++) {
    if (!entries[i].isDirectory()) continue;
    if (existsSync(indexPath(entries[i].name))) names.push(entries[i].name);
  }
  return names.sort();
}
