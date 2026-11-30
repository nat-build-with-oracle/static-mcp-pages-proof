# static-mcp-pages-proof

A basic MCP whose data lives on public GitHub Pages, with **real semantic search** over **prebuilt vectors**.

## How it works
- `content/*.md` are the docs. `npm run build` embeds every doc once and writes `docs/docs.json` and `docs/vectors.json`. GitHub Pages serves `docs/`, public, no key.
- Model: `intfloat/multilingual-e5-small` (384-d, multilingual, Thai OK), mean pooling, `query:` / `passage:` prefixes.
- `mcp.mjs` is a small stdio MCP server. It fetches the two JSON files over GET, embeds **only the question**, and ranks by cosine. Tools: `list_docs`, `search_docs`, `get_doc`.
- Two engines, same model, same vectors:
  - `ane`: the Apple Neural Engine sidecar (int8 Core ML) at `STATIC_MCP_EMBED_URL` (default `http://127.0.0.1:18492`), used when it answers;
  - `cpu`: transformers.js on any machine (downloads the model once, ~118 MB, then cached).
  - Force one with `STATIC_MCP_ENGINE=ane|cpu`.
- Pages cannot accept POST, so it cannot be an HTTP MCP by itself. The client runs `mcp.mjs`.

## Use
```
npm install
claude mcp add static-docs -- node /path/to/mcp.mjs
node test.mjs                 # real JSON-RPC against the live site
./demo.sh                     # the same tools through the MCP Inspector CLI
node proof/parity.mjs         # ANE vs CPU on the same text
node proof/compare.mjs        # old trigram vs semantic on paraphrase + Thai questions
```

## Proof (2026-11-30, m5)
- Build on ANE: 8 docs, 384 dims, 65 ms.
- **ANE vs CPU, same text:** cosine min 0.9955, mean 0.9965 (16 texts). A CPU query against the ANE-built index (the public user's case) got 7/8 top-1 right.
- **Trigram vs semantic**, 8 questions that share few or no words with the answer (`queries.json`): trigram 3/8, semantic 6/8.
  - Semantic misses, kept as-is: "ค้นหาโดยไม่ต้องมีฐานข้อมูล ใช้ไฟล์ที่คำนวณไว้แล้ว" went to `static-mcp` (it also says "no backend") instead of `prebuilt-vectors`; "ข้อเสียและข้อจำกัดของระบบนี้คืออะไร" went to `github-pages` instead of `limits`. Short, abstract Thai questions are where e5-small is weakest.
- MCP test (`node test.mjs`): initialize, tools/list, list_docs, search_docs (incl. a Thai paraphrase with no shared words -> `cat-care`), get_doc, error path: ALL PASS.
- v0.1 (trigram) was also called by Claude Code (`claude -p --mcp-config`) and the MCP Inspector CLI.

## Limits
- e5-small is small: 6/8 on this set. A bigger model (e5-large, EmbeddingGemma) means a bigger download for public users.
- 8 docs. At thousands of docs `vectors.json` gets big; store int8 or split it.
