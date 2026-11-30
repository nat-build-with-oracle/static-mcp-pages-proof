---
name: static-docs
description: Answer questions about how this static MCP works (GitHub Pages, prebuilt vectors, limits) from the static-docs soul, citing the doc it came from.
---

# Static MCP docs (static-docs soul)

1. If `search_docs` is not available, call `soul_load` with `static-docs` first.
2. Call `search_docs` with the question, `k` 3, then `get_doc` on the best hit.
3. Answer from the doc text and name the doc id. If the top score is below about 0.8, say the docs may not cover it.
