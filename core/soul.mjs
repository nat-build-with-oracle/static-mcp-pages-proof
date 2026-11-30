// A soul turned into tools: (source) -> { name, title, tools[], handlers{} }. Pure: no transport, no I/O of its own.
import { pickEmbedder, cosine } from './embedders.mjs';

export async function soulTools(source) {
  const m = await source.manifest();
  const p = m.tools?.prefix ?? m.name;
  const name = k => m.tools?.[k]?.name ?? `${p}_${k}`;
  const desc = (k, d) => m.tools?.[k]?.description ?? d;
  const engine = pickEmbedder(m.embed.model); engine.catch(() => {});     // start choosing (and loading) now
  const tools = [
    { name: name('list'), description: desc('list', `List every item in ${m.title}.`), inputSchema: { type: 'object', properties: {} } },
    { name: name('search'), description: desc('search', `Semantic search in ${m.title} (Thai or English).`), inputSchema: { type: 'object', properties: { query: { type: 'string' }, k: { type: 'number' } }, required: ['query'] } },
    { name: name('get'), description: desc('get', `Read one item of ${m.title} by id.`), inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
  ];
  const handlers = {
    [name('list')]: async () => (await source.docs()).map(d => `${d.id}: ${d.title}`).join('\n'),
    [name('get')]: async a => { const d = (await source.docs()).find(d => d.id === a.id); if (!d) throw new Error('no item ' + a.id); return d.text; },
    [name('search')]: async a => {
      const [docs, ix, e] = await Promise.all([source.docs(), source.vectors(), engine]);
      if (ix.model !== m.embed.model) throw new Error(`index built with ${ix.model}, manifest says ${m.embed.model}`);
      const t0 = Date.now(); const [q] = await e.embed([a.query], 'query'); const ms = Date.now() - t0;
      return docs.map(d => [cosine(q, ix.vectors[d.id]), d]).sort((x, y) => y[0] - x[0]).slice(0, Number(a.k) || 3)
        .map(([s, d]) => `${s.toFixed(3)} ${d.id}: ${d.title}`).join('\n') + `\n(query embedded on ${e.id} in ${ms} ms; index built on ${ix.engine})`;
    },
  };
  return { name: m.name, title: m.title, instructions: m.instructions, version: m.version, where: source.where, tools, handlers };
}
