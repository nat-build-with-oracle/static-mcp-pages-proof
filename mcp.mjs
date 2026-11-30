#!/usr/bin/env node
// Minimal stdio MCP server. Reads PUBLIC static files over GET. No deps.
import { embed, cosine } from './lib.mjs';
const BASE = (process.env.STATIC_MCP_BASE || 'https://nat-build-with-oracle.github.io/static-mcp-pages-proof/').replace(/\/?$/, '/');
const get = async p => { const r = await fetch(BASE + p); if (!r.ok) throw new Error(`GET ${BASE}${p} -> ${r.status}`); return r.json(); };
const tools = [
  { name: 'list_docs', description: 'List all docs (id and title).', inputSchema: { type: 'object', properties: {} } },
  { name: 'search_docs', description: 'Search docs by prebuilt vector similarity.', inputSchema: { type: 'object', properties: { query: { type: 'string' }, k: { type: 'number' } }, required: ['query'] } },
  { name: 'get_doc', description: 'Read one doc by id.', inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
];
const call = async (name, a = {}) => {
  const docs = await get('docs.json');
  if (name === 'list_docs') return docs.map(d => `${d.id}: ${d.title}`).join('\n');
  if (name === 'get_doc') { const d = docs.find(d => d.id === a.id); if (!d) throw new Error('no doc ' + a.id); return d.text; }
  if (name === 'search_docs') {
    const { vectors } = await get('vectors.json'); const q = embed(a.query);
    return docs.map(d => [cosine(q, vectors[d.id]), d]).sort((x, y) => y[0] - x[0]).slice(0, a.k || 3)
      .map(([s, d]) => `${s.toFixed(3)} ${d.id}: ${d.title}`).join('\n');
  }
  throw new Error('unknown tool ' + name);
};
const send = m => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n');
let buf = '';
process.stdin.on('data', async c => {
  buf += c; let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line) continue;
    const m = JSON.parse(line); if (m.id === undefined) continue; // notifications
    try {
      if (m.method === 'initialize') send({ id: m.id, result: { protocolVersion: m.params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'static-mcp-pages-proof', version: '0.1.0' } } });
      else if (m.method === 'tools/list') send({ id: m.id, result: { tools } });
      else if (m.method === 'tools/call') send({ id: m.id, result: { content: [{ type: 'text', text: await call(m.params.name, m.params.arguments) }] } });
      else if (m.method === 'ping') send({ id: m.id, result: {} });
      else send({ id: m.id, error: { code: -32601, message: 'method not found' } });
    } catch (e) { m.method === 'tools/call' ? send({ id: m.id, result: { isError: true, content: [{ type: 'text', text: String(e.message) }] } }) : send({ id: m.id, error: { code: -32603, message: String(e.message) } }); }
  }
});
