---
name: new-soul
description: Add a new soul (dataset) to the static MCP and publish it on GitHub Pages - write souls/<name>/soul.json + content/*.md, build vectors (ANE or CPU), update the souls.json catalog, run the tests, push, verify live. Use when asked for "a new soul", "new dataset for the MCP", "add <topic> to static MCP", "/new-soul <name>".
installer: create-shortcut
created_at: 2026-11-30T12:11:30+07:00
created_session: 33ed0766
---

# /new-soul

Add a dataset to the static MCP: one body (`mcp.mjs`), a new soul.

## Step 0: Init

```bash
date "+🕐 %H:%M %Z (%A %d %B %Y)" && cd /opt/Code/github.com/nat-build-with-oracle/static-mcp-pages-proof && git status --short && ls souls/
```

## Instructions

1. **Name + prefix.** `<name>` is kebab-case. Pick a short tool prefix (`food` gives `food_list / food_search / food_get`). It must not clash with any other soul's tool names (the host refuses a clash).
2. **Write the soul:**
   ```
   souls/<name>/soul.json      {"name": "<name>", "title": "...", "instructions": "Search first, then <prefix>_get.",
                                "embed": {"model": "intfloat/multilingual-e5-small"}, "tools": {"prefix": "<prefix>"}}
   souls/<name>/content/*.md   one item per file, first line "# Title", then the text (Thai or English)
   ```
   Public repo: no secrets, no private or confidential data (Laris Labs internals stay out).
3. **Build:** add `&& node build.mjs souls/<name> docs/<name>` to the `build` script in `package.json` (before `node catalog.mjs docs`), then `npm run -s build`. The ANE sidecar (127.0.0.1:18492) is used when it is up, CPU otherwise; the output line says which.
4. **Test locally** (serve `docs/` on 127.0.0.1, never assume):
   ```bash
   python3 -m http.server 18765 --bind 127.0.0.1 -d docs >/dev/null 2>&1 & SRV=$!
   node mcp.mjs docs/<name>/manifest.json   # or: node test-host.mjs http://127.0.0.1:18765/souls.json
   kill $SRV
   ```
   Ask 2-3 questions that share no words with the answer and check the top hit.
5. **Ship:** commit (`soul: <name>`), `git push`, wait for `https://nat-build-with-oracle.github.io/static-mcp-pages-proof/<name>/manifest.json` to return 200 (background `until curl -sf` loop), then `node test-host.mjs` against live Pages.
6. **Use it:** in Claude Code with the `souls` MCP: `soul_load <name>`; its tools appear at once (`tools/list_changed`). Or a fixed entry: `claude mcp add <name> -- node <repo>/mcp.mjs <manifest URL>`, run from the project directory that should own it (local scope is keyed by cwd).

---

ARGUMENTS: 
