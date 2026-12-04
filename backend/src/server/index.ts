import "dotenv/config";
import express from "express";
import cors from "cors";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { isNonEmptyString, toSources, sendEvent } from "./helpers";
import { generateStream } from "../ai/llm";
import { getIndex, prepareAnswer } from "../ai/pipeline";
import { checkCitations } from "../ai/citations";
import { listIndexedRepos } from "../store/indexStore";

const app = express();
app.use(cors({ origin: "http://localhost:3000" }));
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

app.get("/", (_req, res) => {
  res.send("Hello champ !");
});

app.get("/api/repos", async (_req, res) => {
  try {
    const repos = await listIndexedRepos();
    res.json({ repos });
  } catch (err) {
    console.error("GET /api/repos failed:", err);
    res.status(500).json({ error: "Something went wrong" });
  }
});

app.get("/api/file", async (req, res) => {
  try {
    const repo = req.query.repo;
    if (!isNonEmptyString(repo)) {
      res.status(400).json({ error: "repo is required" });
      return;
    }

    const filePath = req.query.path;
    if (!isNonEmptyString(filePath)) {
      res.status(400).json({ error: "path is required" });
      return;
    }

    let index;
    try {
      index = await getIndex(repo);
    } catch {
      res.status(404).json({ error: `No index for "${repo}"` });
      return;
    }

    if (!index.graph || !(filePath in index.graph.imports)) {
      res.status(404).json({ error: `"${filePath}" is not an indexed file` });
      return;
    }

    const content = await readFile(path.join(index.repoPath, filePath), "utf8");
    res.json({ path: filePath, content });
  } catch (err) {
    console.error("GET /api/file failed:", err);
    res.status(500).json({ error: "Something went wrong" });
  }
});

app.post("/api/ask", async (req, res) => {
  let streaming = false;
  try {
    const body = req.body;
    if (!body) {
      res.status(400).json({ error: "Missing request body" });
      return;
    }

    const repo = body.repo;
    if (!isNonEmptyString(repo)) {
      res.status(400).json({ error: "repo must be a non-empty string" });
      return;
    }

    const question = body.question;
    if (!isNonEmptyString(question)) {
      res.status(400).json({ error: "question must be a non-empty string" });
      return;
    }

    let index;
    try {
      index = await getIndex(repo);
    } catch {
      res.status(404).json({ error: `No index for "${repo}". Run try:index first.` });
      return;
    }

    const prepared = await prepareAnswer(index, question.trim());

    res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache");
    streaming = true;

    sendEvent(res, {
      type: "sources",
      sources: toSources(prepared.allResults),
      graph: prepared.graph,
      onlyExamples: prepared.onlyExamples,
      searchMs: prepared.searchMs,
      graphMs: prepared.graphMs,
    });

    let clientGone = false;
    res.on("close", () => {
      clientGone = true;
    });

    const started = Date.now();
    let firstTokenMs = 0;
    let answer = "";
    for await (const piece of generateStream(prepared.prompt)) {
      if (clientGone) break;
      if (answer === "") firstTokenMs = Date.now() - started;
      answer += piece;
      sendEvent(res, { type: "token", text: piece });
    }
    if (clientGone) return;

    const check = checkCitations(answer, prepared.allResults);
    sendEvent(res, {
      type: "done",
      firstTokenMs,
      totalMs: Date.now() - started,
      citations: check,
    });
    res.end();
  } catch (err) {
    console.error("POST /api/ask failed:", err);
    if (streaming) {
      sendEvent(res, { type: "error", error: "The model failed while answering. Is Ollama running?" });
      res.end();
      return;
    }
    res.status(500).json({ error: "Something went wrong" });
  }
});

const port = Number(process.env.PORT) || 4000;
app.listen(port, () => {
  console.log(`Lantern backend running on http://localhost:${port}`);
});
