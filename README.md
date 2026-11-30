# static-mcp-pages-proof

A generic MCP whose data lives on public GitHub Pages, with **real semantic search** over **prebuilt vectors**. One body, many souls.

## How it works: one body, many souls
- **Body** = `mcp.mjs` + `core/`. Generic. Knows nothing about any dataset.
- **Soul** = a `manifest.json` (name, title, tool names, embedding model) plus the `docs.json` and `vectors.json` it points to. It lives on any static host.
- Same body, different soul, different MCP:
  ```
  claude mcp add static-docs -- node mcp.mjs https://nat-build-with-oracle.github.io/static-mcp-pages-proof/manifest.json
  claude mcp add thai-food   -- node mcp.mjs https://nat-build-with-oracle.github.io/static-mcp-pages-proof/thai-food/manifest.json
  ```
  The first gives `list_docs / search_docs / get_doc`. The second gives `food_list / food_search / food_get`. The code is the same.

Two interfaces, swapped at run time:

| Interface | Methods | Implementations |
|---|---|---|
| **Source** (`core/sources.mjs`) | `manifest()`, `docs()`, `vectors()` | `HttpSource` (Pages, any static URL) · `FileSource` (a folder, no network) |
| **Embedder** (`core/embedders.mjs`) | `available()`, `embed(texts, kind)` | `AneEmbedder` (Apple Neural Engine sidecar) · `CpuEmbedder` (transformers.js, any machine) |

`openSource()` picks the Source from the address (`https://` or a path). `pickEmbedder(model)` picks the first engine that can run the soul's model (`STATIC_MCP_ENGINE=ane|cpu` forces one). `core/server.mjs` only talks to the two interfaces.

## Higher-order: load souls while running
One MCP entry, any number of souls, loaded and unloaded at run time:
```
claude mcp add souls -- node /path/to/mcp.mjs --host            # catalog: souls.json on Pages
```
| Host tool | What it does |
|---|---|
| `soul_catalog` | lists the souls in `souls.json` |
| `soul_load {soul}` | catalog name, manifest URL or path; its tools appear and the server sends `notifications/tools/list_changed` |
| `soul_unload {soul}` | its tools disappear, `list_changed` again |
| `soul_loaded` | what is worn now |

The host declares `capabilities.tools.listChanged: true`. `node mcp.mjs --host <catalog> thai-food` preloads souls at start. `core/soul.mjs` turns a Source into tools; `core/server.mjs` serves a live tool table; `core/host.mjs` is the higher-order part.

## Make a new soul
Shortcut in this repo: `/new-soul <name>` (`.claude/skills/new-soul`). By hand:
```
souls/<name>/soul.json        {"name", "title", "instructions", "embed": {"model"}, "tools": {"prefix"}}
souls/<name>/content/*.md     one file per item; first line "# Title"
node build.mjs souls/<name> docs/<name>     # writes manifest.json, docs.json, vectors.json
node catalog.mjs docs                       # adds it to souls.json
git push                                     # Pages serves it; done
```
Tool names default to `<prefix>_list / _search / _get`. Override per tool with `"tools": {"search": {"name", "description"}}` (the `docs` soul does this).

## Use
```
npm install
npm run build                 # both souls
node test.mjs                 # real JSON-RPC, both souls, live Pages
node test-host.mjs            # host: load, use, unload souls while running
./demo.sh                     # Inspector CLI walkthrough
node proof/parity.mjs         # ANE vs CPU on the same text
node proof/compare.mjs        # old trigram vs semantic
```

## Proof (2026-11-30)
- v0.4 host, live Pages: `node test-host.mjs` ALL PASS (load, list_changed, use, second soul, unload, errors). **Claude Code follows `list_changed`**: a `claude -p --mcp-config` run started with only the 4 `soul_*` tools; after `soul_load thai-food` it found and called `mcp__souls__food_search` in the same run (`0.889 tom-yum: ต้มยำกุ้ง`).
- v0.3 generic: two souls through one body, `node test.mjs`: 16 checks ALL PASS (Thai and English questions, both souls); FileSource read a soul from disk with no network.
- Build on ANE: 8 docs, 384 dims, 65 ms.
- **ANE vs CPU, same text:** cosine min 0.9955, mean 0.9965 (16 texts). A CPU query against the ANE-built index (the public user's case) got 7/8 top-1 right.
- **Trigram vs semantic**, 8 questions that share few or no words with the answer (`queries.json`): trigram 3/8, semantic 6/8.
  - Semantic misses, kept as-is: "ค้นหาโดยไม่ต้องมีฐานข้อมูล ใช้ไฟล์ที่คำนวณไว้แล้ว" went to `static-mcp` (it also says "no backend") instead of `prebuilt-vectors`; "ข้อเสียและข้อจำกัดของระบบนี้คืออะไร" went to `github-pages` instead of `limits`. Short, abstract Thai questions are where e5-small is weakest.
- MCP test (`node test.mjs`): initialize, tools/list, list_docs, search_docs (incl. a Thai paraphrase with no shared words -> `cat-care`), get_doc, error path: ALL PASS.
- v0.1 (trigram) was also called by Claude Code (`claude -p --mcp-config`) and the MCP Inspector CLI.

## Limits
- e5-small is small: 6/8 on this set. A bigger model (e5-large, EmbeddingGemma) means a bigger download for public users.
- 8 docs. At thousands of docs `vectors.json` gets big; store int8 or split it.
