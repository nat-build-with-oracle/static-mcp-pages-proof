// Real test of the generic body with two souls. Talks JSON-RPC over stdio to `node mcp.mjs <soul>`.
//   node test.mjs                     -> both souls live on GitHub Pages
//   node test.mjs <base>              -> both souls under another base (a local copy of docs/)
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
const BASE = (process.argv[2] ?? 'https://nat-build-with-oracle.github.io/static-mcp-pages-proof/').replace(/\/?$/, '/');

function client(soul) {
  const p = spawn('node', ['mcp.mjs', soul], { stdio: ['pipe', 'pipe', 'inherit'] });
  let buf = '', id = 0; const wait = new Map();
  p.stdout.on('data', c => { buf += c; let i; while ((i = buf.indexOf('\n')) >= 0) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); wait.get(m.id)?.(m); } });
  const rpc = (method, params) => new Promise(r => { const n = ++id; wait.set(n, r); p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: n, method, params }) + '\n'); });
  const call = async (name, args = {}) => (await rpc('tools/call', { name, arguments: args })).result;
  return { rpc, call, kill: () => p.kill() };
}
const top = r => r.content[0].text.split('\n')[0];

for (const [soul, expect] of [
  [BASE + 'manifest.json', { name: 'static-docs', tools: ['list_docs', 'search_docs', 'get_doc'], count: 8,
    ask: [['สัตว์เลี้ยงต้องไปหาหมอบ่อยแค่ไหน', 'cat-care'], ['Where can I put a website for free with no backend?', 'github-pages']], read: ['limits', /hashed character trigrams/] }],
  [BASE + 'thai-food/manifest.json', { name: 'thai-food', tools: ['food_list', 'food_search', 'food_get'], count: 6,
    ask: [['something sweet with mango for hot weather', 'mango-sticky-rice'], ['อยากกินอะไรเปรี้ยว ๆ เผ็ด ๆ มีกุ้ง', 'tom-yum'], ['a quick one-plate meal with a fried egg', 'pad-krapow']], read: ['som-tum', /มะละกอ/] }],
]) {
  console.log(`\n== soul ${soul}`);
  const c = client(soul);
  let r = await c.rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
  assert.equal(r.result.serverInfo.name, expect.name); console.log(`PASS initialize -> server "${r.result.serverInfo.name}"`);
  r = await c.rpc('tools/list'); assert.deepEqual(r.result.tools.map(t => t.name), expect.tools); console.log(`PASS tools/list -> ${expect.tools.join(', ')}`);
  const [list, search, get] = expect.tools;
  assert.equal((await c.call(list)).content[0].text.split('\n').length, expect.count); console.log(`PASS ${list} -> ${expect.count} items`);
  for (const [q, want] of expect.ask) { const t = top(await c.call(search, { query: q, k: 3 })); assert.match(t, new RegExp(want)); console.log(`PASS ${search} "${q}" -> ${t}`); }
  assert.match((await c.call(get, { id: expect.read[0] })).content[0].text, expect.read[1]); console.log(`PASS ${get} ${expect.read[0]}`);
  assert.equal((await c.call(get, { id: 'nope' })).isError, true); console.log('PASS error path');
  c.kill();
}
console.log('\nALL PASS');
