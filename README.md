# static-mcp-pages-proof

A basic MCP whose data lives on public GitHub Pages. Proof that "static MCP" works.

## How it works
- `content/*.md` are the docs. `node build.mjs` writes `docs/docs.json` and `docs/vectors.json` (prebuilt vectors). GitHub Pages serves `docs/`.
- `mcp.mjs` is a tiny stdio MCP server (no dependencies). It fetches those files over GET and answers `list_docs`, `search_docs`, `get_doc`. Only the query is embedded at search time.
- Pages cannot accept POST, so it cannot be an HTTP MCP by itself. The client runs `mcp.mjs`.

## Use
```
claude mcp add static-docs -- node /path/to/mcp.mjs
node test.mjs   # runs the real protocol against the live site
./demo.sh       # same tools through the official MCP Inspector CLI
npx @modelcontextprotocol/inspector node mcp.mjs   # Inspector web UI
```

## Limits
Vectors are hashed character trigrams: they match spelling, not meaning. Swap `embed()` in `lib.mjs` for a real model for semantic search.

## Proof (2026-11-30)
- Live site: https://nat-build-with-oracle.github.io/static-mcp-pages-proof/ (HTTP 200, public, no key).
- `node test.mjs` against the live Pages URL: initialize, tools/list, list_docs (5), search_docs, get_doc, error path: ALL PASS.
- Independent client: `npx @modelcontextprotocol/inspector --cli node mcp.mjs --method tools/list` listed the 3 tools; `tools/call search_docs` returned ranked hits.
- Claude Code as the client: `claude -p --mcp-config mcp.json` (Sonnet) called `search_docs` then `get_doc` on its own and quoted the github-pages doc: "It answers GET requests only, so it cannot run a server or accept POST requests."
