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
```

## Limits
Vectors are hashed character trigrams: they match spelling, not meaning. Swap `embed()` in `lib.mjs` for a real model for semantic search.
