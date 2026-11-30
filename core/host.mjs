// Higher-order MCP: a server whose tools load other MCPs (souls) at run time.
//   soul_catalog            what souls exist (souls.json on the static host)
//   soul_load {soul}        catalog name, manifest URL or path -> its tools appear (tools/list_changed).
//                           A URL that is NOT in the catalog needs the user's yes first (elicitation, MRTR).
//   soul_unload {soul}      its tools disappear
//   soul_loaded             what is worn right now
//   soul_verify {soul}      re-embed every item here and compare with the published vectors (long: runs as a task)
// Skills (io.modelcontextprotocol/skills): the host's own soul-host skill + every catalog soul's SKILL.md.
import { readFileSync } from 'node:fs';
import { createHmac, randomBytes } from 'node:crypto';
import { openSource } from './sources.mjs';
import { soulTools } from './soul.mjs';
import { skillEntry } from './skills.mjs';
import { pickEmbedder, cosine } from './embedders.mjs';

const HOST_SKILL = readFileSync(new URL('../skills/soul-host/SKILL.md', import.meta.url), 'utf8');
const KEY = randomBytes(32);                         // per process: requestState is only valid for this server run
const sign = obj => { const b = Buffer.from(JSON.stringify(obj)).toString('base64url'); return b + '.' + createHmac('sha256', KEY).update(b).digest('base64url'); };
const unsign = s => { const [b, mac] = String(s).split('.'); if (!b || mac !== createHmac('sha256', KEY).update(b).digest('base64url')) throw new Error('requestState failed verification'); return JSON.parse(Buffer.from(b, 'base64url')); };

export function makeHost({ catalogUrl, preload = [] }) {
  const worn = new Map();                     // soul name -> soulTools(...)
  let changed = () => {};
  const catalog = async () => { const r = await fetch(catalogUrl); if (!r.ok) throw new Error(`GET ${catalogUrl} -> ${r.status}`); return r.json(); };
  const lookup = async s => {                 // -> { addr, listed }
    const hit = (await catalog()).souls.find(x => x.name === s || new URL(x.manifest, catalogUrl).href === s);
    if (hit) return { addr: new URL(hit.manifest, catalogUrl).href, listed: true };
    if (/^https?:\/\/|\.json$/.test(s)) return { addr: s, listed: false };
    throw new Error(`no soul "${s}" in the catalog; try soul_catalog`);
  };
  const load = async addr => {
    const soul = await soulTools(openSource(addr));
    const taken = new Set([...own.map(t => t.name), ...[...worn.values()].filter(w => w.name !== soul.name).flatMap(w => w.tools.map(t => t.name))]);
    const clash = soul.tools.find(t => taken.has(t.name)); if (clash) throw new Error(`tool ${clash.name} is already taken`);
    worn.set(soul.name, soul); changed();
    return soul;
  };
  const loadedText = s => `loaded ${s.name} from ${s.where}\ntools: ${s.tools.map(t => t.name).join(', ')}${s.instructions ? '\n' + s.instructions : ''}`;

  const own = [
    { name: 'soul_catalog', description: 'List the souls (static MCP datasets) that can be loaded.', inputSchema: { type: 'object', properties: {} } },
    { name: 'soul_load', description: 'Load a soul by catalog name, manifest URL or path. Its tools appear right away (tools/list_changed). A URL outside the catalog asks the user to confirm.', inputSchema: { type: 'object', properties: { soul: { type: 'string' } }, required: ['soul'] } },
    { name: 'soul_unload', description: 'Unload a soul; its tools disappear.', inputSchema: { type: 'object', properties: { soul: { type: 'string' } }, required: ['soul'] } },
    { name: 'soul_loaded', description: 'List the souls loaded now and their tools.', inputSchema: { type: 'object', properties: {} } },
    { name: 'soul_verify', description: 'Re-embed every item of a soul on this machine and compare with its published vectors (cosine per item). Slow: runs as a background task when the client supports tasks.', inputSchema: { type: 'object', properties: { soul: { type: 'string' }, engine: { type: 'string', enum: ['auto', 'ane', 'cpu'] } }, required: ['soul'] } },
  ];

  async function verify(a, ctx) {
    const { addr } = await lookup(a.soul);
    const src = openSource(addr); const m = await src.manifest();
    const [docs, ix] = await Promise.all([src.docs(), src.vectors()]);
    const e = await pickEmbedder(m.embed.model, a.engine ?? 'auto');
    const rows = [];
    for (const [i, d] of docs.entries()) {
      if (ctx.signal?.aborted) throw new Error('cancelled');
      ctx.progress?.(`embedding ${i + 1}/${docs.length} on ${e.id}`);
      const [v] = await e.embed([d.text], 'passage');
      rows.push([cosine(v, ix.vectors[d.id]), d.id]);
    }
    const min = Math.min(...rows.map(r => r[0]));
    return `verify ${m.name}: ${docs.length} items re-embedded on ${e.id}, index built on ${ix.engine}\n` +
      rows.map(([c, id]) => `${c.toFixed(4)} ${id}`).join('\n') + `\nmin cosine ${min.toFixed(4)} -> ${min >= 0.99 ? 'OK, index matches' : 'MISMATCH'}`;
  }

  const ownHandlers = {
    soul_catalog: async () => (await catalog()).souls.map(s => `${s.name}: ${s.title} (${s.count} items)${worn.has(s.name) ? '  [loaded]' : ''}`).join('\n'),
    soul_load: async (a, ctx) => {
      const { addr, listed } = await lookup(a.soul);
      if (listed) return loadedText(await load(addr));
      // Not in the catalog: ask the user first (multi round-trip request, stateless).
      const answer = ctx.inputResponses?.confirm_unlisted;
      if (ctx.requestState && answer) {
        const st = unsign(ctx.requestState);
        if (st.addr !== addr || Date.now() > st.exp) throw new Error('requestState does not match this request or has expired');
        if (answer.action === 'accept' && answer.content?.load === true) return loadedText(await load(addr));
        return `not loaded: the user said no (${answer.action})`;
      }
      if (!ctx.modern || !ctx.caps?.elicitation) throw new Error(`${addr} is not in the catalog; this client cannot ask the user to confirm, so it is not loaded`);
      return { inputRequired: {
        inputRequests: { confirm_unlisted: { method: 'elicitation/create', params: { mode: 'form',
          message: `Load a soul that is NOT in the catalog?\n${addr}\nIts text and tool descriptions will reach the model.`,
          requestedSchema: { type: 'object', properties: { load: { type: 'boolean', title: 'Load it', default: false } }, required: ['load'] } } } },
        requestState: sign({ addr, exp: Date.now() + 10 * 60000 }) } };
    },
    soul_unload: async a => { if (!worn.delete(a.soul)) throw new Error(`${a.soul} is not loaded`); changed(); return `unloaded ${a.soul}`; },
    soul_loaded: async () => [...worn.values()].map(s => `${s.name}: ${s.tools.map(t => t.name).join(', ')}`).join('\n') || '(none)',
    soul_verify: verify,
  };

  // Skills: the host skill + the SKILL.md each catalog soul publishes next to its data.
  let skillCache = null;
  const skills = {
    list: async () => {
      if (skillCache && Date.now() - skillCache.at < 60000) return skillCache.list;
      const list = [skillEntry(HOST_SKILL)];
      for (const s of (await catalog()).souls) {
        try { const src = openSource(new URL(s.manifest, catalogUrl).href); const m = await src.manifest();
              if (m.data.skill) list.push(skillEntry(await src.text(m.data.skill))); }
        catch (e) { console.error(`skill of ${s.name}: ${e.message}`); }
      }
      skillCache = { at: Date.now(), list }; return list;
    },
    get: async uri => (await skills.list()).find(e => e.uri === uri) ?? null,
  };

  return {
    info: { name: 'soul-host', version: '0.5.0' },
    setChanged: f => { changed = f; },
    preload: () => Promise.all(preload.map(s => lookup(s).then(x => load(x.addr)).catch(e => console.error(`preload ${s}: ${e.message}`)))),
    instructions: () => 'Higher-order MCP. Call soul_catalog to see datasets, soul_load to wear one; its tools then appear.' +
      [...worn.values()].map(s => s.instructions ? `\n[${s.name}] ${s.instructions}` : '').join(''),
    tools: () => [...own, ...[...worn.values()].flatMap(s => s.tools)],
    long: n => n === 'soul_verify',
    call: async (n, a, ctx) => {
      const h = ownHandlers[n] ?? [...worn.values()].find(s => s.handlers[n])?.handlers[n];
      if (!h) throw new Error('unknown tool ' + n);
      return h(a, ctx);
    },
    skills,
  };
}
