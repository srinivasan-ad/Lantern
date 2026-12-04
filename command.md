# Lantern: commands 🏮

All commands are PowerShell, run from the `Lantern` root folder unless noted.

## 1. Start Ollama (the local AI models)

Easiest: open **Ollama** from the Start menu (the llama icon appears in the system tray).

Or, in a separate PowerShell window that you leave open:
```powershell
ollama serve
```

Check it's running and the models are there:
```powershell
ollama list
```
You should see `qwen2.5-coder:7b` and `nomic-embed-text`. If they're missing:
```powershell
ollama pull qwen2.5-coder:7b
ollama pull nomic-embed-text
```

## 2. Install dependencies (after pulling new code or when packages change)
```powershell
npm install --ignore-scripts
```

## 3. Run the app (backend + frontend together)
```powershell
npm run dev
```
- Backend: http://localhost:{decide_port}
- Frontend: http://localhost:3000{default_port}

## 4. Test scripts

| What | Command |
| --- | --- |
| Talk to the model (`generate` + `embed`) | `npm run try:llm -w backend` |
| List a repo's files (walker) | `npm run try:walker -w backend -- ../repos/express` |
| Print a file's AST | `npm run try:ast -w backend -- ../repos/express/lib/application.js 3` |
| List a file's imports | `npm run try:imports -w backend -- ../repos/express/lib/application.js` |
| Chunk a repo (chunker) | `npm run try:chunker -w backend -- ../repos/express` |
| Build the full index (one by one) | `npm run try:index -w backend -- ../repos/express` |
| Build the full index (batched, e.g. 32) | `npm run try:index -w backend -- ../repos/express 32` |
| Ask a question (search + Qwen answer) | `npm run try:ask -w backend -- express "how are templates rendered?"` |
| Search an indexed repo | `npm run try:search -w backend -- express "how are errors handled?"` |
| Test cosine similarity | `npm run try:similarity -w backend` |
| Type-check the backend | `npm run typecheck -w backend` |

## 5. Test repos
```powershell
git clone --depth 1 https://github.com/expressjs/express repos/express
```

## 6. Reset things
- Delete a repo's index: delete the folder `.lantern\express`
- First-time `.env` setup: `copy backend\.env.example backend\.env`
