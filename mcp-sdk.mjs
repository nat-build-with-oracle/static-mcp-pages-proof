#!/usr/bin/env node
// The souls host on the OFFICIAL MCP SDK v2 (@modelcontextprotocol/server 2.4). Still no backend:
// souls and SKILL.md files are static files fetched from GitHub Pages; the embedding model runs locally.
//   node mcp-sdk.mjs [catalog URL] [souls to preload...]
// Same tools, skills and behaviour as `node mcp.mjs --host`; the SDK does the wire protocol
// (server/discover, per-request _meta, resultType, subscriptions/listen, list_changed, MRTR, caching).
console.log = console.error;                                   // stdout is reserved for JSON-RPC
import { McpServer, fromJsonSchema, inputRequired, inputResponse, createRequestStateCodec } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { SkillsExtension, skillEntry } from '@modelcontextprotocol/server/ext/skills';
import * as z from 'zod/v4';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { openSource } from './core/sources.mjs';
import { soulTools } from './core/soul.mjs';
import { pickEmbedder, cosine } from './core/embedders.mjs';

const PAGES = 'https://nat-build-with-oracle.github.io/static-mcp-pages-proof/';
const args = process.argv.slice(2);
const catalogUrl = args[0] && /souls\.json$/.test(args[0]) ? args[0] : PAGES + 'souls.json';
const preload = args.filter(a => a !== catalogUrl);
const HOST_SKILL = readFileSync(new URL('./skills/soul-host/SKILL.md', import.meta.url), 'utf8');

const catalog = async () => { const r = await fetch(catalogUrl); if (!r.ok) throw new Error(`GET ${catalogUrl} -> ${r.status}`); return r.json(); };
const text = t => ({ content: [{ type: 'text', text: t }] });
const fail = e => ({ content: [{ type: 'text', text: String(e.message ?? e) }], isError: true });
const lookup = async s => {
  const hit = (await catalog()).souls.find(x => x.name === s || new URL(x.manifest, catalogUrl).href === s);
  if (hit) return { addr: new URL(hit.manifest, catalogUrl).href, listed: true };
  if (/^https?:\/\/|\.json$/.test(s)) return { addr: s, listed: false };
  throw new Error(`no soul "${s}" in the catalog; try soul_catalog`);
};

// Skills, static: the host skill + each catalog soul's SKILL.md, fetched over GET (SDK SkillSource).
let skillCache = null;
const skillText = new Map();                                    // SKILL.md uri -> text (the SDK entry carries digests, not bytes)
async function allSkills() {
  if (skillCache && Date.now() - skillCache.at < 60000) return skillCache.list;
  const list = [await skillEntry('soul-host', { 'SKILL.md': HOST_SKILL })]; skillText.set(list[0].uri, HOST_SKILL);
  for (const s of (await catalog()).souls) {
    try { const src = openSource(new URL(s.manifest, catalogUrl).href); const m = await src.manifest();
          if (m.data.skill) { const md = await src.text(m.data.skill); const e = await skillEntry(md.match(/^name:\s*(.+)$/m)[1].trim(), { 'SKILL.md': md }); skillText.set(e.uri, md); list.push(e); } }
    catch (e) { console.error(`skill of ${s.name}: ${e.message}`); }
  }
  skillCache = { at: Date.now(), list }; return list;
}
const skills = new SkillsExtension({
  cacheHint: { ttlMs: 60000, cacheScope: 'public' },
  source: {
    list: async () => ({ skills: await allSkills() }),
    get: async uri => (await allSkills()).find(e => e.uri === uri),
    read: async uri => { await allSkills(); return skillText.has(uri) ? { text: skillText.get(uri), mimeType: 'text/markdown' } : undefined; },
  },
});

const KEY = randomBytes(32);
const stateCodec = createRequestStateCodec({ key: KEY, ttlSeconds: 600 });

async function buildServer() {
  const server = new McpServer({ name: 'soul-host', version: '0.6.0' },
    { capabilities: { tools: { listChanged: true } }, requestState: { verify: stateCodec.verify },
      instructions: 'Higher-order MCP. Call soul_catalog to see datasets, soul_load to wear one; its tools then appear.' });
  const worn = new Map();                                       // soul name -> { soul, tools: RegisteredTool[] }

  const wear = async addr => {
    const soul = await soulTools(openSource(addr));
    const taken = new Set(['soul_catalog', 'soul_load', 'soul_unload', 'soul_loaded', 'soul_verify', ...[...worn.values()].filter(w => w.soul.name !== soul.name).flatMap(w => w.soul.tools.map(t => t.name))]);
    const clash = soul.tools.find(t => taken.has(t.name)); if (clash) throw new Error(`tool ${clash.name} is already taken`);
    worn.get(soul.name)?.tools.forEach(t => t.remove());
    const tools = soul.tools.map(t => server.registerTool(t.name, { description: t.description, inputSchema: fromJsonSchema(t.inputSchema) },
      async a => { try { return text(await soul.handlers[t.name](a)); } catch (e) { return fail(e); } }));
    worn.set(soul.name, { soul, tools });                       // registering on a connected server sends tools/list_changed
    return soul;
  };
  const loaded = s => `loaded ${s.name} from ${s.where}\ntools: ${s.tools.map(t => t.name).join(', ')}${s.instructions ? '\n' + s.instructions : ''}`;

  server.registerTool('soul_catalog', { description: 'List the souls (static MCP datasets) that can be loaded.' },
    async () => { try { return text((await catalog()).souls.map(s => `${s.name}: ${s.title} (${s.count} items)${worn.has(s.name) ? '  [loaded]' : ''}`).join('\n')); } catch (e) { return fail(e); } });

  const confirm = z.object({ load: z.boolean().describe('Load it') });
  server.registerTool('soul_load', { description: 'Load a soul by catalog name, manifest URL or path. Its tools appear right away (tools/list_changed). A URL outside the catalog asks the user to confirm.',
    inputSchema: z.object({ soul: z.string() }) },
    async ({ soul }, ctx) => {
      try {
        const { addr, listed } = await lookup(soul);
        if (listed) return text(loaded(await wear(addr)));
        const view = inputResponse(ctx.mcpReq.inputResponses, 'confirm_unlisted');
        if (view?.kind === 'elicit') {
          const st = await ctx.mcpReq.requestState();
          if (st?.addr !== addr) throw new Error('requestState does not match this request');
          if (view.action === 'accept' && view.content?.load === true) return text(loaded(await wear(addr)));
          return text(`not loaded: the user said no (${view.action})`);
        }
        return inputRequired({
          inputRequests: { confirm_unlisted: inputRequired.elicit({ message: `Load a soul that is NOT in the catalog?\n${addr}\nIts text and tool descriptions will reach the model.`, requestedSchema: confirm }) },
          requestState: await stateCodec.mint({ addr }) });
      } catch (e) { return fail(e); }
    });

  server.registerTool('soul_unload', { description: 'Unload a soul; its tools disappear.', inputSchema: z.object({ soul: z.string() }) },
    async ({ soul }) => { const w = worn.get(soul); if (!w) return fail(`${soul} is not loaded`); w.tools.forEach(t => t.remove()); worn.delete(soul); return text(`unloaded ${soul}`); });

  server.registerTool('soul_loaded', { description: 'List the souls loaded now and their tools.' },
    async () => text([...worn.values()].map(w => `${w.soul.name}: ${w.soul.tools.map(t => t.name).join(', ')}`).join('\n') || '(none)'));

  server.registerTool('soul_verify', { description: 'Re-embed every item of a soul on this machine and compare with its published vectors (cosine per item).',
    inputSchema: z.object({ soul: z.string(), engine: z.enum(['auto', 'ane', 'cpu']).optional() }) },
    async ({ soul, engine }) => {
      try {
        const src = openSource((await lookup(soul)).addr); const m = await src.manifest();
        const [docs, ix] = await Promise.all([src.docs(), src.vectors()]);
        const e = await pickEmbedder(m.embed.model, engine ?? 'auto');
        const rows = []; for (const d of docs) { const [v] = await e.embed([d.text], 'passage'); rows.push([cosine(v, ix.vectors[d.id]), d.id]); }
        const min = Math.min(...rows.map(r => r[0]));
        return text(`verify ${m.name}: ${docs.length} items re-embedded on ${e.id}, index built on ${ix.engine}\n` + rows.map(([c, id]) => `${c.toFixed(4)} ${id}`).join('\n') + `\nmin cosine ${min.toFixed(4)} -> ${min >= 0.99 ? 'OK, index matches' : 'MISMATCH'}`);
      } catch (e) { return fail(e); }
    });

  skills.attach(server);                                         // before connecting
  return Promise.all(preload.map(s => lookup(s).then(x => wear(x.addr)).catch(e => console.error(`preload ${s}: ${e.message}`)))).then(() => server);
}

const handle = serveStdio(buildServer, { onerror: e => console.error('mcp-sdk:', e.message) });
process.on('SIGINT', () => { void handle.close(); });
