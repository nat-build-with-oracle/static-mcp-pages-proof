# static-mcp-pages-proof

A generic MCP whose data lives on public GitHub Pages, with **real semantic search** over **prebuilt vectors**. One body, many souls.

## How it works: one body, many souls
- **Body** = `mcp.mjs` + `core/`. Generic. Knows nothing about any dataset.
- **Soul** = a `manifest.json` (name, title, tool names, embedding model) plus the `docs.json` and `vectors.json` it points to. It lives on any static host.
- Same body, different soul, different MCP:
  ```
  claude mcp add static-docs -- node mcp.mjs https://nat-build-with-oracle.github.io/static-mcp-pages-proof/manifest.json
  claude mcp add thai-food   -- node mcp.mjs https://nat-build-with-oracle.github.io/static-mcp-pages-proof/thai-food/manifest.json
  claude mcp add home-solar  -- node mcp.mjs https://nat-build-with-oracle.github.io/static-mcp-pages-proof/home-solar/manifest.json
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

## v0.7: the GET-only layer (no MCP client, no server)
Pages answers GET only, so it cannot be a remote MCP server (POST returns 405). What GET *can* serve, built by `static-layer.mjs`:

| File | What it is |
|---|---|
| `llms.txt`, `<soul>/llms.txt` | what is here, with links (the llms.txt convention) |
| `llms-full.txt` | the text of every item of every soul in one file, so an agent can read it with one fetch |
| `<soul>/md/<id>.md` | the raw markdown of each item |
| `server-card.json` | an MCP Server Card ([SEP-2127](https://modelcontextprotocol.io/seps/2127-mcp-server-cards.md), Final): identity + repo, **no `remotes`**, because a card describes remote endpoints and we have none |
| `.well-known/agent-skills/index.json` + `<name>/SKILL.md` | skills discovery (Cloudflare draft 0.2.0): name, type `skill-md`, description, url, `sha256:` digest |

`node test-static.mjs` checks all of it with plain GET: every link answers 200, every skill digest matches the bytes served, the card validates against the official schema (`proof/server-card.schema.json`), and POST still returns 405 (live only).
What GET cannot do: embed a query, so semantic search still needs the local MCP; and claude.ai / Codex cloud connectors need an endpoint that accepts POST.
Caveats: the Server Card location is not fixed yet (the spec recommends `<endpoint>/server-card`; with no endpoint we publish `/server-card.json`); the agent-skills index is a draft.

## v0.5: the 2026-07-28 spec (skills, tasks, elicitation)
The server is **dual-era**: an old client that sends `initialize` gets 2025-11-25 behaviour; a client that sends per-request `_meta` (`io.modelcontextprotocol/protocolVersion: 2026-07-28`) gets the stateless protocol.

| Feature | How it works here |
|---|---|
| `server/discover` | versions, capabilities, `extensions` (skills + tasks), `resultType`, `ttlMs`, `cacheScope`; unknown version -> `-32022` |
| `subscriptions/listen` | `toolsListChanged` opt-in; `notifications/tools/list_changed` carries the subscription id (the modern way `soul_load` tells the client) |
| **Skills** (`io.modelcontextprotocol/skills`, SEP-2640) | `skills/list`, `skills/get`, `resources/read skill://<name>/SKILL.md`, sha256 digest + size per file. Skills: `soul-host` (built in) + every catalog soul's `SKILL.md`, published next to its data |
| **Tasks** (`io.modelcontextprotocol/tasks`) | `soul_verify` re-embeds a soul and compares it with the published vectors. Client declared tasks -> `resultType: "task"`, then `tasks/get` (result inline), `tasks/cancel`. Never a task to a client that did not ask |
| **Elicitation** (multi round-trip) | `soul_load` of a URL outside the catalog returns `input_required` with an `elicitation/create` form and an HMAC-signed `requestState`; the retry with `accept` loads it, `decline`/`cancel` does not |

Proof (2026-11-30, Claude Code 2.1.332): `node test-modern.mjs` 19 checks ALL PASS. A trace of what Claude Code sent (`STATIC_MCP_TRACE=<file>`): `server/discover` -> `subscriptions/listen` -> `tools/list`; after `soul_load` it re-listed tools by itself; the unlisted `soul_load` came twice (MRTR: `-p` has no dialog, so it retried with `cancel`); in a stream-json `-p` run with `CLAUDE_AUTO_BACKGROUND_TASKS=1`, `soul_verify` became a server task, Claude Code polled `tasks/get` twice and reported `min cosine 0.9943 -> OK` (CPU re-embed vs ANE-built index).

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
node test-modern.mjs          # 2026-07-28: discover, subscriptions, skills, tasks, elicitation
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

## v0.6: compatible with the official MCP SDK v2, still no backend
Two entry points, same souls, same static files on Pages, same tests:

| | `mcp.mjs --host` (hand-written, no SDK) | `mcp-sdk.mjs` (official `@modelcontextprotocol/server` 2.4) |
|---|---|---|
| Era handling | own dual-era code (`core/server.mjs`) | `serveStdio(factory)`: SDK picks the era, pins one instance per connection |
| `server/discover`, `resultType`, `ttlMs`, errors | hand-built | SDK |
| `list_changed` | one per change | one per `registerTool` (3 per soul load) |
| Skills | own `skills/list`, `skills/get` | `SkillsExtension` with a `SkillSource` that serves the fetched `SKILL.md` files |
| Elicitation | hand-rolled MRTR + HMAC state | `inputRequired.elicit` + `createRequestStateCodec` |
| Tasks (`soul_verify` as a task) | yes | **no**: SDK 2.4 has no high-level Tasks API (task wire types are `@deprecated`); `soul_verify` runs as a normal call |
| Error codes | `isError` results | spec codes: `-32602` bad `requestState`, `-32021` client lacks elicitation |
| Dependencies | transformers.js | + `@modelcontextprotocol/server`, `zod` |

```
claude mcp add souls -- node /path/to/mcp-sdk.mjs      # the SDK build, catalog from Pages
npm run test:sdk                                        # test-modern + test-host against it
```
Proof (2026-11-30): `test-modern` and `test-host` ALL PASS on **both** entry points (the SDK one skips Tasks); `inspector --verify` verified the 3 skills on the SDK build; Claude Code (`-p`) loaded `thai-food`, called `food_search` (`0.875 mango-sticky-rice`), and the unlisted `soul_load` round-tripped through `inputRequired`.

## Verify the skills with the official Inspector
```
npx @modelcontextprotocol/inspector --cli node mcp.mjs --host --method skills/list --verify --require-digests
```
Inspector 2.13 connects the legacy way (`initialize`), so the legacy `initialize` reply also lists `extensions["io.modelcontextprotocol/skills"]`, and `skills/*` results always carry `resultType`, `ttlMs`, `cacheScope`. Output: `Verified 3 skills and 3 files: no conformance errors` (exit 0).

## Skills proven in an interactive Claude Code session (2026-11-30, v2.1.332)
A fresh interactive session with only `souls` (`mcp-sdk.mjs`): `/skills` listed `souls:soul-host`, `souls:static-docs`, `souls:thai-food` (each "mcp", about 50-60 tokens; "Skills from MCP servers are in beta"). Then `/souls:thai-food อยากกินอะไรเปรี้ยว ๆ เผ็ด ๆ มีกุ้ง` made the model follow the skill: `soul_load thai-food`, `food_search` (0.889 tom-yum), `food_get tom-yum`, and answer from the note only (it said the note has no quantities, per the skill's "do not invent steps"). `claude -p` does not load MCP skills; use an interactive session.

## Proof from claude.ai and Codex web (2026-11-30)
| Where | What was done | Result |
|---|---|---|
| claude.ai (Sonnet 5.5, incognito chat) | asked to fetch `llms.txt`, `.well-known/agent-skills/index.json`, `thai-food/llms.txt` | "Read 3 pages": all fetched over GET; it reported the 3 skills with the same sha256 digests as ours and picked ต้มยำกุ้ง for the Thai question (it said it did not recompute the hashes itself) |
| claude.ai Settings > Add custom connector | entered the Pages URL as the MCP server URL | "Connecting to the server: **405**", then "Couldn't check the server". Cancelled, nothing saved |
| Codex web (ChatGPT cloud environment) | ran `curl` + `sha256sum` in its sandbox | `llms.txt` 200; all 3 skill files matched their digests; **POST final = 405, GET final = 200** (the first line `HTTP/1.1 200 OK` of `curl -i \| head -1` was the sandbox proxy, not our host) |

So the GET-only layer works from both products, and neither can use Pages as a remote MCP server (the connector check needs a POST endpoint). Screenshots are not committed: they show the account's private connector list.

## Changes after v0.5
- `souls/docs/content/limits.md` said the vectors were trigrams (true in v0.1, stale since v0.2). Rewritten for e5-small; with it, `proof/compare.mjs` went from semantic 6/8 to 7/8 (the Thai "limits" question now finds `limits`). Caught by the book's claims review.

- `SKILL.md` 404'd on Pages after the v0.5 publish: GitHub Pages runs Jekyll by default and turns every `.md` into `.html`. `catalog.mjs` now writes `docs/.nojekyll`.

## Limits
- e5-small is small: 6/8 on this set. A bigger model (e5-large, EmbeddingGemma) means a bigger download for public users.
- 8 docs. At thousands of docs `vectors.json` gets big; store int8 or split it.

## Soul: home-solar (real data, anonymized)

`souls/home-solar` is one house's rooftop solar: 948 days of hourly solar and house use, with battery what-ifs.
The notes are written by `souls/home-solar/make_content.py` from an already scrubbed export: no coordinates,
place names or ids, and house use averaged per month. A leak sweep runs before publishing.

- 35 notes: `overview`, `model`, `battery-decision` (0-3 packs of 16 kWh with 17 panels) and one `month-YYYY-MM` per month.
  Each month note carries today's numbers and the 17-panel numbers with 0-3 packs.
- Tools: `solar_list`, `solar_search`, `solar_get`. Energy units only, no money.
- A named month: call `solar_get month-YYYY-MM`. The small e5 vectors blur month names: "April 2026" ranks May and March
  as close as April. Questions about the decision, the model and the system rank the right note first.
- Test: `node test-solar.mjs [catalog URL]` (load, 6 questions, 2 direct gets).
