// Higher-order MCP: a server whose tools load other MCPs (souls) at run time.
//   soul_catalog            what souls exist (souls.json on the static host)
//   soul_load {soul}        catalog name, manifest URL or path -> its tools appear, list_changed is sent
//   soul_unload {soul}      its tools disappear, list_changed is sent
//   soul_loaded             what is worn right now
import { openSource } from './sources.mjs';
import { soulTools } from './soul.mjs';

export function makeHost({ catalogUrl, preload = [] }) {
  const worn = new Map();                     // soul name -> soulTools(...)
  let notify = () => {};
  const catalog = async () => { const r = await fetch(catalogUrl); if (!r.ok) throw new Error(`GET ${catalogUrl} -> ${r.status}`); return r.json(); };
  const resolve = async s => {
    if (/^https?:\/\/|\.json$/.test(s)) return s;
    const hit = (await catalog()).souls.find(x => x.name === s);
    if (!hit) throw new Error(`no soul "${s}" in the catalog; try soul_catalog`);
    return new URL(hit.manifest, catalogUrl).href;
  };
  const load = async s => {
    const soul = await soulTools(openSource(await resolve(s)));
    const taken = new Set([...own.map(t => t.name), ...[...worn.values()].filter(w => w.name !== soul.name).flatMap(w => w.tools.map(t => t.name))]);
    const clash = soul.tools.find(t => taken.has(t.name)); if (clash) throw new Error(`tool ${clash.name} is already taken`);
    worn.set(soul.name, soul); notify();
    return soul;
  };
  const own = [
    { name: 'soul_catalog', description: 'List the souls (static MCP datasets) that can be loaded.', inputSchema: { type: 'object', properties: {} } },
    { name: 'soul_load', description: 'Load a soul by catalog name, manifest URL or path. Its tools appear right away (tools/list_changed).', inputSchema: { type: 'object', properties: { soul: { type: 'string' } }, required: ['soul'] } },
    { name: 'soul_unload', description: 'Unload a soul; its tools disappear.', inputSchema: { type: 'object', properties: { soul: { type: 'string' } }, required: ['soul'] } },
    { name: 'soul_loaded', description: 'List the souls loaded now and their tools.', inputSchema: { type: 'object', properties: {} } },
  ];
  const ownHandlers = {
    soul_catalog: async () => (await catalog()).souls.map(s => `${s.name}: ${s.title} (${s.count} items)${worn.has(s.name) ? '  [loaded]' : ''}`).join('\n'),
    soul_load: async a => { const s = await load(a.soul); return `loaded ${s.name} from ${s.where}\ntools: ${s.tools.map(t => t.name).join(', ')}${s.instructions ? '\n' + s.instructions : ''}`; },
    soul_unload: async a => { if (!worn.delete(a.soul)) throw new Error(`${a.soul} is not loaded`); notify(); return `unloaded ${a.soul}`; },
    soul_loaded: async () => [...worn.values()].map(s => `${s.name}: ${s.tools.map(t => t.name).join(', ')}`).join('\n') || '(none)',
  };
  const table = {
    tools: () => [...own, ...[...worn.values()].flatMap(s => s.tools)],
    handler: n => ownHandlers[n] ?? [...worn.values()].find(s => s.handlers[n])?.handlers[n],
  };
  return {
    table, setNotify: f => { notify = f; },
    preload: () => Promise.all(preload.map(s => load(s).catch(e => console.error(`preload ${s}: ${e.message}`)))),
    instructions: () => 'Higher-order MCP. Call soul_catalog to see datasets, soul_load to wear one; its tools then appear.' +
      [...worn.values()].map(s => s.instructions ? `\n[${s.name}] ${s.instructions}` : '').join(''),
  };
}
