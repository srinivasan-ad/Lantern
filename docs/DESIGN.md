# Lantern: design notes

How each part works and why it's built that way. Measurements behind the decisions are in [BENCHMARKS.md](../BENCHMARKS.md).

## Indexing (once per repo)

### Walker (`backend/src/indexer/walker.ts`)
- Iterative DFS with a stack of folders (no recursion, so deep repos can't overflow the call stack).
- Skips `node_modules`, `.git`, `dist`, `build`, `.next`, `coverage`, and files over 200 KB (usually generated or minified).
- Keeps `.ts .tsx .js .jsx .mjs .cjs`. Paths are relative to the repo root and always use `/`, so they look the same on Windows and Linux.

### Parser (`backend/src/indexer/parser.ts`)
- tree-sitter with WASM grammars (JavaScript, TypeScript, TSX), so `npm install --ignore-scripts` works with no native builds.
- Each grammar is loaded once and cached.

### Chunker (`backend/src/indexer/chunker.ts`)
- One chunk per function, class and method. Methods are named `Class.method`; property functions like `app.handle = function () {}` are named after the property, because Express defines most of its API that way.
- Whatever top-level code is left over (requires, `module.exports`, `app.get(...)` calls) goes into one **module chunk** per file.
- **Real line numbers:** the module chunk is built from statements spread across the file. Gaps between them are padded with empty lines, so line *i* of the chunk is always file line `startLine + i`. Without this, the text was shorter than its line range and every citation drifted (`app.get` showed as line 27 instead of 36).
- A statement that starts on the line the previous one ended on (`app.use(x); // note`) is joined onto that line instead of starting a new one.
- Children are pushed onto the DFS stack in reverse, so the first child is visited first.

### Embedder (`backend/src/indexer/embedder.ts`)
- Each chunk is embedded with a header: `search_document: <path>\n<kind> <name>\n\n<code>`. The path and name help search match questions like "where is the server started?".
- Requests are batched (32 per request): 2.1× faster than one request per chunk.

### Dependency graph (`backend/src/indexer/graph.ts`)
- `findImports` walks the syntax tree and collects every `require('x')`, `import ... from 'x'` and `export ... from 'x'` (a re-export is a dependency too). `require(someVar)` is skipped, since its value can't be known without running the code. Duplicates are removed, keeping file order.
- `resolveImport` turns an import string into a repo file the way Node does:
  - only `./` and `../` imports point to repo files; anything else (`router`, `node:http`) is a package and returns `null`;
  - start from the importing file's folder and follow the path, using `path.posix` so paths keep `/` (plain `path.join` uses `\` on Windows and would never match the walker's paths);
  - try the exact path, then each extension, then `folder/index.*`;
  - `path.posix.join(base, "index")` also handles the repo root: `join(".", "index")` is `"index"`, not `"./index"`.
  - "Does this file exist?" is a lookup in a `Set` of the walker's paths, not a disk read.
- `buildGraph` stores two adjacency lists, `imports` and `importedBy`, with an entry for every file (even files with no edges). Two strings can resolve to the same file (`'../..'` and `'../../'`), so each edge is stored once.
- Express: 142 files, 154 edges. The graph is saved in the index next to the chunks.

## Answering (per question)

### Pipeline (`backend/src/ai/pipeline.ts`)
- search → graph expansion (if needed) → prompt. Shared by the `try:ask` script and the server; generating the answer is left to the caller, so the script can print it and the server can stream it.
- `index.json` is about 4 MB, so each repo's index is loaded once and kept in memory.

### Search (`backend/src/retrieval/search.ts`, `similarity.ts`)
- The question is embedded with the `search_query:` prefix (the pair of `search_document:` used for chunks).
- Every chunk is scored with cosine similarity; exact search over all chunks is fast enough here (under 1 ms of scoring for Express), so there's no vector database. An HNSW index is the upgrade if a repo ever gets big enough for search speed to matter.
- Test files (`test/...`) get their score × 0.9, so identical test stubs don't push real code out of the top 5.
- Results with identical text are skipped.

### Graph expansion (`backend/src/retrieval/expand.ts`)
- **When it runs:** only when every search result is example or test code, which is the sign that search missed the real implementation. If search found core library code, it's trusted as is.
- **Why not a score cut-off:** that was tried first. The one useful neighbour (`examples/route-separation/index.js` for "how does routing work?") scored the same as the noise, about 0.91 of the weakest search result, because the whole point of the graph is finding code that search scores low.
- **How it works:** a multi-source BFS. All files search found start at hop 0 and are marked visited. Neighbours come from both `imports` (code the file uses) and `importedBy` (code that uses the file); the routing fix comes from `importedBy`.
  - Nodes are marked visited when they're added to the queue, so a file reachable from two starting points is queued once.
  - The queue is an array with a `head` index instead of `shift()`, which would be O(n) per pop.
  - Hop limit 1: files at hop 1 are added but not expanded.
  - Test files are skipped as neighbours.
- From each neighbour file, the chunk closest to the question is picked, then the best 5 are kept. The cap matters for hub files: the repo's `index.js` has 96 importers.
- Every added chunk carries a reason (`imports examples/route-separation/user.js`), shown in the prompt and in the UI.

### Prompt (`backend/src/ai/prompts.ts`)
- Order: rules → code → question. The question goes last, closest to where the model starts writing.
- Every code line is prefixed with its real line number; without that, "precise" citations were guesses. Empty lines are left out (the module chunk padding), and every shown line keeps its own number.
- Labels sit right next to the code (`⚠ EXAMPLE CODE`, `related: imports ...`): a small model follows those far better than a rule at the top.
- The citation examples in the rules use the first retrieved file. With a fixed example like `(lib/view.js:...)`, the 7B model copied the `lib/` prefix onto other files.
- Whether all retrieved code is example/test code is decided in code and stated as a fact in the prompt, not left to the model.

### Generation (`backend/src/ai/llm.ts`)
- `num_ctx: 8192`: the default context is small and cut off the start of long prompts, which is where the rules are. `temperature: 0.2` for focused answers.
- Streaming: with `stream: true` Ollama sends one JSON object per line (`{"response":"Rout","done":false}`). The body is read as it arrives and split on newlines; a network chunk can end mid-line, so the unfinished part waits for the next read.

### Citation checker (`backend/src/ai/citations.ts`)
- Finds every `(file:start-end)` in the answer and checks it against the chunks that were in the prompt.
- Catches invented files and lines outside every chunk shown for that file. Can't catch a wrong line number that still falls inside a shown chunk.

## Server (`backend/src/server/`)
- `GET /api/repos`: indexed repos, for the repo picker.
- `GET /api/file?repo=...&path=...`: one file for the code viewer. Only files in the index are served, which also blocks paths like `../../secret.txt`.
- `POST /api/ask`: the answer is streamed as NDJSON events, one JSON object per line:
  - `{"type":"sources", ...}` the chunks the answer is based on (sent first)
  - `{"type":"token","text":"..."}` pieces of the answer as the model writes them
  - `{"type":"done", ...}` timings and the citation check
  - `{"type":"error","error":"..."}` if something fails after streaming started
- Once streaming starts, errors become an `error` event instead of a status code. If the user closes the page or presses Stop, generation stops.
- Route handlers check inputs early and return the error right away, with a try/catch per route.

## UI (`frontend/app/`)
- Answers are parsed for `**bold**`, `` `code` `` and citations; citations become buttons that open the code viewer. Citations that failed the check are crossed out.
- The code viewer splits files on `\r\n` as well as `\n`: Windows checkouts leave a `\r` at the end of each line, which broke the highlighter.
- `highlight.tsx` is a small JS/TS highlighter with no packages: comments, strings, numbers and keywords, carrying open `/* */` comments from line to line. Not a full parser, it just has to look right.
- Stop uses an `AbortController`. Enter sends, Shift+Enter adds a new line (and nothing is sent while an IME is composing).
- On small screens the code viewer opens as a full-screen panel when a citation is clicked.
