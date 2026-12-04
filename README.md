# Lantern 🏮

**Ask questions about a JavaScript/TypeScript codebase and get answers that cite the exact lines.**
Runs fully local on a consumer 8 GB GPU with [Ollama](https://ollama.com). No code leaves your machine.

<!-- Demo GIF: record a question, the streamed answer, and a citation click opening the code viewer. -->
<!-- ![Lantern demo](docs/demo.gif) -->

```
❓ how does routing work?

Routing in this example is defined in index.js (examples/route-separation/index.js:1-55).
1. The root URL (/) calls site.index (examples/route-separation/index.js:34-36)
2. /users calls user.list, /user/:id{/:op} calls user.load (examples/route-separation/index.js:40-47)
...
✅ All 11 citations point to code that was in the prompt.
```

## Features

- **Citations you can click.** Every point in an answer ends with `(file:lines)`. Clicking one opens the file in a code viewer with those lines highlighted.
- **Citations checked by code.** After each answer, Lantern verifies every citation: the file must have been in the prompt and the lines inside code that was shown. Bad citations are crossed out.
- **Code-aware chunking.** Files are split into real code units (functions, classes, methods, module-level code) using [tree-sitter](https://tree-sitter.github.io/), not fixed-size text windows.
- **Dependency-graph retrieval.** Imports are parsed into a file graph. When search only finds example or test code, a 1-hop BFS pulls in the files connected to it, such as the file that wires up the handlers search found.
- **Streaming answers.** Text appears as the model writes it.
- **Sources panel.** Shows which chunks the answer used, their similarity scores, and which ones came from the graph and why.
- **Fully local.** Qwen2.5-Coder 7B for answers and nomic-embed-text for embeddings, both through Ollama.

## How it works

```mermaid
flowchart LR
  subgraph Indexing["Indexing (once per repo)"]
    A[Walk files] --> B[Parse with tree-sitter] --> C[Chunk into functions,<br/>classes, module code] --> D[Embed chunks<br/>nomic-embed-text] --> E[(index.json<br/>chunks + vectors + graph)]
    B --> G[Find + resolve imports] --> E
  end
  subgraph Answering["Answering (per question)"]
    Q[Question] --> S[Embed + cosine search<br/>top 5 chunks] --> X{Only example/<br/>test code?}
    X -- yes --> BFS[1-hop BFS over<br/>import graph] --> P
    X -- no --> P[Prompt with<br/>line-numbered code]
    P --> M[Qwen2.5-Coder 7B<br/>streamed] --> V[Citation check]
  end
  E --> S
```

1. **Walk** the repo (iterative DFS, skips `node_modules`, `dist`, files over 200 KB).
2. **Parse** each file into a syntax tree with tree-sitter (WASM grammars for JS, TS, TSX).
3. **Chunk** the tree into functions, classes, methods (`Class.method`), property functions (`app.handle`), and one module chunk per file for the top-level code left over. Every chunk keeps its real line numbers.
4. **Embed** each chunk with a header (`path`, `kind`, `name`) in batches of 32.
5. **Build the dependency graph:** find every `require`/`import`/re-export, resolve `'./view'` to `lib/view.js` the way Node does, and store `imports` and `importedBy` adjacency lists.
6. **Search:** embed the question and rank all chunks by cosine similarity (test files ×0.9, duplicates skipped).
7. **Expand** (only when search found nothing but example/test code): multi-source BFS, 1 hop, in both directions; the best-matching chunk from each neighbour file, at most 5.
8. **Prompt:** rules + line-numbered code with labels (`⚠ EXAMPLE CODE`, `related: imports user.js`) + the question.
9. **Answer** is streamed from the model, then every citation is checked.

## Measured results

All numbers on the [Express](https://github.com/expressjs/express) repo (142 files, 377 chunks), RTX 4060 8 GB. Details and method in [BENCHMARKS.md](BENCHMARKS.md).

| What | Result |
| --- | --- |
| Embedding throughput, batching | **2.1× faster** (39.6 → 83.8 chunks/s), benchmarked batch sizes 1–64; chose 32 (16 reaches 96% of peak at half the size) |
| Search latency | ~90 ms warm (exact search over all chunks) |
| Graph | 142 files, 154 import edges; BFS + scoring < 1 ms |
| Prompt iterations | 4 measured versions: removed invented file paths, added exact line citations |
| Line numbers in chunks | 0 mismatches across 12,426 code lines, checked against the real files |

**Example: the dependency graph on "how does routing work?"**

| | Without graph | With graph |
| --- | --- | --- |
| Context | Only the route handlers (`user.js`, `post.js`) | + `examples/route-separation/index.js`, where the routes are defined |
| Answer | Wrong: "each route is defined in its respective file" | Right: real routes (`/`, `/users`, `/user/:id{/:op}`) with correct line citations |

## Things I learned building it

- **Use code for anything code can decide.** Whether all retrieved code is example code, or whether a citation points at code that was shown, is checked in code instead of asked of the model.
- **When a model is wrong in a consistent way, suspect the input.** Citations were always ~9 lines off. The cause was a chunking bug that dropped lines between statements, not the model.
- **Small models copy examples literally.** A fixed citation example `(lib/view.js:…)` made the model put `lib/` in front of example paths. Building the example from a real retrieved file fixed it.
- **A score threshold can't filter graph neighbours.** The useful neighbour scored the same as the noise (0.90–0.92 of the weakest search result), because the graph's value is finding code that search scores low. So the graph runs based on structure instead: only when search found no core code.
- **One run proves nothing.** The same prompt sometimes produced an answer with no citations. Evaluation needs several runs per question.

## Run it locally

**Requirements:** Node.js 20+, [Ollama](https://ollama.com), and a GPU with ~8 GB of VRAM (or patience on CPU).

```bash
# 1. Models
ollama pull qwen2.5-coder:7b
ollama pull nomic-embed-text

# 2. Install (WASM grammars, so no native builds needed)
npm install --ignore-scripts
cp backend/.env.example backend/.env

# 3. Index a repo (Express as an example)
git clone --depth 1 https://github.com/expressjs/express repos/express
npm run try:index -w backend -- ../repos/express 32

# 4. Start the backend (port 4000) and the UI (port 3000)
npm run dev
```

Open http://localhost:3000 and ask a question. You can also ask from the terminal:

```bash
npm run try:ask -w backend -- express "how are templates rendered?"
```

The answer model is set in `backend/.env` (`OLLAMA_MODEL`), so you can swap in another Ollama model without re-indexing.

## Project layout

```
backend/src/
  indexer/    walker, tree-sitter parser, chunker, embedder, dependency graph
  retrieval/  cosine similarity, search, graph expansion (BFS)
  ai/         Ollama calls (incl. streaming), prompt, citation checker, shared pipeline
  store/      index save/load (.lantern/<repo>/index.json)
  server/     Express API: /api/repos, /api/ask (streamed NDJSON), /api/file
frontend/app/ Next.js UI: chat, citation chips, code viewer, sources
```

How each part works and why it's built that way is in [docs/DESIGN.md](docs/DESIGN.md).

Every stage has a small script to try it on its own (`try:walker`, `try:chunker`, `try:graph`, `try:search`, `try:ask`, …). See [command.md](command.md).

## Limitations

- JavaScript and TypeScript only.
- Search is by meaning only, so questions worded differently from the code ("native APIs" vs `http.IncomingMessage`) can miss. Keyword search with rank fusion is planned.
- A 7B model sometimes leaves out citations or explains *what* code does without *why*.
- The citation check can't catch a wrong line number that still falls inside a chunk that was shown.
- Very large functions aren't split yet.

## Roadmap

- Evaluation set (questions with known answers, several runs each) to measure retrieval accuracy and citation rate
- Comparing answer models (Qwen2.5-Coder 7B vs newer local models)
- Keyword search + rank fusion, a `package.json` overview chunk
- Background indexing job queue and an "Index a repo" button
- Lantern as an MCP server, so other AI tools can use its index
