# Lantern: benchmarks 🏮

Indexing speed on **Express** (142 files, 377 chunks).
Machine: i7 13th gen, 32 GB RAM, RTX 4060 8 GB. Embedding model: `nomic-embed-text` via Ollama.

**How to measure:** do one warm-up run first (ignore it), then run 3 times and record the middle (median) result. Change one thing at a time.

Command:
```powershell
npm run try:index -w backend -- ../repos/express
```

## Embedding speed

| Date | Change | Embed time | Chunks/s | Notes |
| --- | --- | --- | --- | --- |
| 2026-11-19 | One request per chunk, raw code only | 38.9 s | 9.7 | Cold start (model loading into GPU). Not a fair baseline. |
| 2026-11-19 | One request per chunk, + header (path, kind, name, `search_document:`) | ~9.5 s | **39.6** | Warm. Runs: 36.5, 41.3, 39.6, 40.6, 37.7 → median 39.6. **Baseline.** |
| 2026-11-20 | Batching, size 8 | 4.9 s | 77.1 | Runs: 75.0, 77.1, 77.7 → median 77.1. 1.9× baseline. |
| 2026-11-20 | Batching, size 16 | ~4.7 s | 80.9 | Runs: 81.0, 80.9, 80.9 → median 80.9. |
| 2026-11-20 | Batching, size 16 | ~4.7 s | 80.9 | Runs: 81.0, 80.0, 80.9 → median 80.9. |
| 2026-11-20 | Batching, size 32 | 4.5 s | **83.8** | Runs: 92.4, 82.3, 83.8 → median 83.8 (92.4 was an outlier). **2.1× baseline.** |
| 2026-11-20 | Batching, size 64 | 4.6 s | 82.4 | Runs: 83.2, 81.5 → about 82.4. Same as 32 within noise. |

**Takeaway:** batching makes embedding about 2.1× faster (39.6 → ~83 chunks/s).

Curve (median chunks/s): **1 → 39.6 · 8 → 77.1 · 16 → 80.9 · 32 → 83.8 · 64 → 82.4**

Most of the gain comes by batch size 8 (fewer requests, less per-request overhead). After that it's diminishing returns,
and it flattens around 32 (64 is the same within noise). **Default: 32.** (The first 92.4 reading for batch 32 was an outlier.)

## Decision: which batch size? (2026-11-20)

**Question:** Speed peaks at 32, but isn't 16 the best value, since it gets nearly the same speed with half the batch size?

**Answer:** It depends on what a bigger batch costs. This is the "knee of the curve" trade-off:

| Batch size | Chunks/s | Share of peak |
| --- | --- | --- |
| 8 | 77.1 | 92% |
| 16 | 80.9 | 96.5% |
| 32 | 83.8 | 100% |

- If bigger batches are effectively free (true right now: small texts, plenty of VRAM), take the peak: **32**.
- If bigger batches cost something (tight memory, Qwen running on the same GPU at the same time, wanting more frequent
  progress updates since progress reports once per batch), **16** is the smarter pick: 96.5% of peak at half the size.

**Decision:** use **32** for now. Revisit and consider **16** once indexing and answering questions can run on the GPU at the same time.

Interview line: *"Throughput peaked at 32, but 16 reached 96% of that at half the batch size, so under memory pressure I'd choose 16."*

## Search quality: test penalty + duplicate skipping (2026-11-21)

Change: test chunks (`test/...`) get their score × 0.9 (`TEST_PENALTY`), and results with identical text are skipped
so the top 5 isn't filled with copies.

| Question | Before | After |
| --- | --- | --- |
| "where is the server started?" | `app.listen` at #2 (a test helper at #1) | **`app.listen` at #1** ✅ |
| "how are templates rendered?" | 4 identical test stubs + `res.render` at #5 | **`res.render` #1, `View.prototype.render` (lib/view.js) #3, `app.render` #5**: 3 core functions ✅ |
| "how does routing work?" | test helpers (`fn3`, `handler2`) at #1 and #5 | route-separation examples. Tests gone, but no core code (Express 5's routing lives in the separate `router` package) |
| "how are errors handled?" | error examples | unchanged (no test chunks were in the top 5). Real error handling lives in the `finalhandler` package |

Notes:
- Scores bunch together (about 0.53–0.72); the order matters, not the raw numbers.
- Cold start: the first search after a break took about 3 s (embedding model loading). Warm searches take about 90 ms.
- Next quality ideas: `package.json` overview chunk (so the AI knows about `router`/`finalhandler`), comments above
  functions, keyword search + rank fusion, eval set.

## Answer quality: prompt engineering (2026-11-21)

Question: "how are templates rendered?" Same 5 retrieved chunks every time. Model: qwen2.5-coder:7b.

| Version | Change | Result | Time |
| --- | --- | --- | --- |
| v1 | Basic rules (use only given code, cite, admit gaps, be concise) | Correct core chain, but **invented `lib/engine.js`** (doesn't exist), cited `app.handle` (not in prompt), 8 steps + repeated summary, mixed the `GithubView` example into the core flow | 17.5 s |
| v2 | + "only cite files in the Code headers, never invent", "examples/test aren't core", "max 6 points, no summary"; temperature 0.2 | No invented files ✅, short ✅, but **dropped line citations** and **still mixed the example in** (said core `View` fetches from GitHub) | 7.7 s |
| v3 | + a `⚠ EXAMPLE CODE` label **on the chunk header itself**, + "end every point with its citation, e.g. (lib/view.js:133-159)" | **All correct:** a citation on every point, the example clearly separated as point 6, nothing invented, 6 points ✅ | 12.4 s |

| v4 | + "every point must cite, leave out what you can't cite", "if no code implements it, say so first"; **line numbers on every code line**; a code-level check adds a NOTE (and a printed warning) when all retrieved chunks are example/test code | Templates: correct, with **exact** narrow citations (e.g. lib/response.js:920 = the real `app.render(...)` line, checked against the source), honest that the engine isn't shown. res.json: no regression. Routing: the warning fires reliably, but the 7B model still doesn't clearly say "no core code" and **invents the URLs** (the route definitions live in `examples/route-separation/index.js`, which wasn't retrieved) | 4–8 s |

Lessons:
- **Use code for anything code can decide** (e.g. "are all results examples?"); use the model only for language.
- Without line numbers in the prompt, "precise" narrow citations are **guesses**. With them, they're real and checkable.
- Prompt wording hit its ceiling on the routing question with a 7B model. The fix there is **retrieval** (the dependency graph would pull in `index.js` through its imports), or a stronger model.
- Small models follow **labels right next to the code** far better than general rules at the top of the prompt.
- **Concrete limits** ("max 6 points") and **exact format examples** ("e.g. (lib/view.js:133-159)") work better than vague asks ("be concise", "cite sources").
- Answer time scales with answer length (the model writes one token at a time): v2 was fastest because it was shortest. v3 is a bit slower because of the citations, which are worth it.

## Retrieval: dependency graph expansion (2026-12-03)

Change: after search, a 1-hop multi-source BFS over the import graph (both `imports` and `importedBy`, test files skipped)
adds the best-matching chunk from each neighbouring file, capped at 5 extra chunks (`backend/src/retrieval/expand.ts`).
Graph on Express: 142 files, 154 import edges. BFS + scoring takes < 1 ms; the extra question embedding adds ~100–200 ms.

Question: "how does routing work?" Same 5 search results both times (route-separation handlers in user.js, post.js, site.js).

| | Graph off | Graph on |
| --- | --- | --- |
| Extra context | none | `examples/route-separation/index.js:1-55` (added because it imports user.js), which holds every `app.get(...)` |
| Real routes in the answer | none; calls the handlers "routes" without URLs | `/`, `/users`, `/user/:id{/:op}`, all real |
| Structure | **wrong**: "each route is defined in its respective file" | **right**: routes defined in index.js, handlers in separate modules |
| Citation paths | correct (`examples/route-separation/...`) | **invented** `lib/index.js`, `lib/user.js` (copied the `lib/` prefix from the fixed citation examples in the rules) |
| Prompt | ~743 tokens, 7.8 s | ~1,109 tokens |

Hub check: `index.js` (repo root) has 96 importers. Starting from it, the BFS finds ~30 non-test neighbours; the cap keeps the best 5.

Follow-up fixes (same day, to verify):
- Citation examples in the rules now use a real file from the retrieved code instead of a fixed `lib/...` path.
- `backend/src/ai/citations.ts` checks every citation after the answer: file must have been in the prompt, lines must be
  inside a shown chunk. On the graph-on answer above it flags 4/4 citations; on the graph-off answer 0/8.
  Limits: can't catch a wrong line that is still inside a shown chunk; doesn't parse "(file:14-24, 40-47)" yet.

Lessons:
- The graph fixed **what the answer says** (retrieval); it didn't fix **how the model cites** (prompting). Two separate problems.
- Small models copy examples literally, including parts that don't apply. Make examples come from the real data.

### Line-number bug found and fixed (2026-12-03)

After the citation-example fix, paths were right but every line in the routing answer was ~9 off (`app.get('/')` cited
as 27, really 36). Cause: **our bug, not the model's.** Module chunks joined the leftover top-level statements and dropped
everything between them, so `examples/route-separation/index.js` had 42 text lines for a 1-55 range, and the prompt
numbered them 1, 2, 3... The model cited exactly what it was shown.

Fix: the chunker pads gaps with empty lines (and joins a statement onto the previous line when they share it, e.g.
`app.use(x); // comment`), and `withLineNumbers` skips empty lines so padding costs no tokens.
Check: every non-empty chunk line compared with the real file across Express: **12,426 lines, 0 mismatches** (was 8 after
the first attempt, all same-line comments in examples/vhost).

Routing answer after re-indexing (graph on): real routes, correct structure, correct paths, and line citations that match the
file (`/` at 34-36, user routes 40-47, posts 49-51, server start 52-55). One point cites 7-12 for middleware that is set up
on 26-32. Citation checker: 11/11 pass.

Lessons:
- When a model is wrong in a *consistent* way (always ~9 lines off), suspect the input before the model.
- The citation checker passed the wrong lines because they were still inside the chunk's range. Range checks can't catch
  wrong-but-plausible numbers; a correct prompt can.


### When should the graph run? (2026-12-03)

Problem: on questions where search already found the right core code, the graph added unrelated neighbours
(templates: `normalizeType`, an example file, `createApplication`; res.json: `app`, `parseExtendedQueryString`).

Tried: a **pass mark**, so a neighbour needs score ≥ weakest search score × 0.95. Measured (neighbour score ÷ weakest search score):

| Question | Neighbour | Ratio | Useful? |
| --- | --- | --- | --- |
| routing | examples/route-separation/index.js | 0.91 | **yes, essential** |
| templates | lib/utils.js normalizeType | 0.92 | no |
| templates | examples/view-constructor/index.js | 0.91 | no |
| templates | lib/express.js createApplication | 0.88 | no |
| res.json | lib/express.js app | 0.90 | no |
| res.json | lib/utils.js parseExtendedQueryString | 0.81 | no |

**Result: no threshold separates them.** The useful neighbour scores the same as the noise. With 0.95 it was skipped,
and the routing answer went back to wrong ("each route is defined in its respective file") and invented `/user/:id/update`.
Why: the graph's value is finding code that search scores LOW (a 55-line setup file doesn't "sound like" the question),
so filtering by that same score undoes the graph.

**Decision (option A):** run the expansion only when every search result is example/test code. If search found core code,
trust it. Fixes routing, leaves templates and res.json untouched. Revisit with the eval set against
"always add the top 1-2 neighbours".

### The model is not consistent run to run

"how are templates rendered?" twice with the **identical** prompt (1,444 tokens, no graph chunks):
run 1 correct with 6/6 citations; run 2 the same steps with **no citations at all**. So the earlier citation-free
templates answer was not caused by the graph. Lesson: one run per question proves nothing; the eval set needs several runs
per question (e.g. 3) and should report how often citations are missing.
