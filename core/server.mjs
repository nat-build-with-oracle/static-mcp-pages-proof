// The body: a stdio MCP server that wears whatever soul (Source) it is given.
// Tool names, descriptions, server name and instructions all come from the soul's manifest.
import { pickEmbedder, cosine } from './embedders.mjs';

export async function serve(source, { input = process.stdin, output = process.stdout } = {}) {
  const m = await source.manifest();
  const p = m.tools?.prefix ?? m.name;
  const name = k => m.tools?.[k]?.name ?? `${p}_${k}`;
  const desc = (k, d) => m.tools?.[k]?.description ?? d;
  const tools = [
    { name: name('list'), description: desc('list', `List every item in ${m.title}.`), inputSchema: { type: 'object', properties: {} } },
    { name: name('search'), description: desc('search', `Semantic search in ${m.title}.`), inputSchema: { type: 'object', properties: { query: { type: 'string' }, k: { type: 'number' } }, required: ['query'] } },
    { name: name('get'), description: desc('get', `Read one item of ${m.title} by id.`), inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
  ];
  const engine = pickEmbedder(m.embed.model); engine.catch(() => {});     // start choosing (and loading) now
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
  const send = msg => output.write(JSON.stringify({ jsonrpc: '2.0', ...msg }) + '\n');
  let buf = '';
  input.on('data', async c => {
    buf += c; let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line) continue;
      const r = JSON.parse(line); if (r.id === undefined) continue;          // notifications need no answer
      try {
        if (r.method === 'initialize') send({ id: r.id, result: { protocolVersion: r.params?.protocolVersion || '2025-06-18', capabilities: { tools: {} },
          serverInfo: { name: m.name, version: m.version ?? '0.3.0' }, ...(m.instructions && { instructions: m.instructions }) } });
        else if (r.method === 'tools/list') send({ id: r.id, result: { tools } });
        else if (r.method === 'tools/call') {
          const h = handlers[r.params.name]; if (!h) throw Object.assign(new Error('unknown tool ' + r.params.name), { tool: true });
          send({ id: r.id, result: { content: [{ type: 'text', text: await h(r.params.arguments ?? {}) }] } });
        } else if (r.method === 'ping') send({ id: r.id, result: {} });
        else send({ id: r.id, error: { code: -32601, message: 'method not found' } });
      } catch (err) {
        r.method === 'tools/call' ? send({ id: r.id, result: { isError: true, content: [{ type: 'text', text: String(err.message) }] } })
          : send({ id: r.id, error: { code: -32603, message: String(err.message) } });
      }
    }
  });
}
