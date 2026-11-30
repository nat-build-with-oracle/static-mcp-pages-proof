---
name: soul-host
description: How to use the souls MCP - list datasets with soul_catalog, load one with soul_load, then search it with the tools it adds; verify an index with soul_verify.
---

# Using the souls MCP

The souls server is a higher-order MCP. It starts with a few host tools and grows new tools when a dataset ("soul") is loaded.

1. Call `soul_catalog` to see which souls exist and how many items each has.
2. Call `soul_load` with the soul's name. Its tools appear right away (for example `food_list`, `food_search`, `food_get`).
3. Search first with the soul's `*_search` tool (Thai or English both work), then read the full item with `*_get`.
4. Call `soul_unload` when done so the tool list stays short.
5. `soul_verify` re-embeds every item on this machine and compares it with the published vectors. It can take a while, so it runs as a background task when the client supports tasks.

Loading a soul from a URL that is not in the catalog asks the user to confirm first.
