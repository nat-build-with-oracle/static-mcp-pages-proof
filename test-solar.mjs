// Real test of the home-solar soul through the host: load it, ask questions that share few words with the answer.
//   node test-solar.mjs [catalog URL]   default: souls.json on GitHub Pages
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
const CAT = process.argv[2] ?? 'https://nat-build-with-oracle.github.io/static-mcp-pages-proof/souls.json';
const p = spawn('node', (process.env.STATIC_MCP_ENTRY ?? 'mcp.mjs') === 'mcp-sdk.mjs' ? ['mcp-sdk.mjs', CAT] : ['mcp.mjs', '--host', CAT], { stdio: ['pipe', 'pipe', 'inherit'] });
let buf = '', id = 0, changed = 0, lastChanged = 0;   // the official SDK sends one list_changed per registered tool, so assert "at least one new"
const gotChanged = () => { assert.ok(changed > lastChanged, 'a new tools/list_changed arrived'); lastChanged = changed; }; const wait = new Map();
p.stdout.on('data', c => { buf += c; let i; while ((i = buf.indexOf('\n')) >= 0) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
  if (m.method === 'notifications/tools/list_changed') changed++; else wait.get(m.id)?.(m); } });
const rpc = (method, params) => new Promise(r => { const n = ++id; wait.set(n, r); p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: n, method, params }) + '\n'); });
const call = async (name, args = {}) => (await rpc('tools/call', { name, arguments: args })).result;
const names = async () => (await rpc('tools/list')).result.tools.map(t => t.name);
console.log('catalog:', CAT);

let r = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
assert.equal(r.result.capabilities.tools.listChanged, true); console.log('PASS initialize: soul-host, tools.listChanged = true');
await call('soul_load', { soul: 'home-solar' }); gotChanged();
assert.ok((await names()).includes('solar_search')); console.log('PASS soul_load home-solar -> solar_search');
for (const [q, want] of [['how many battery packs should we buy', /battery-decision/], ['แบตกี่ก้อนดี', /^[0-9.]+ battery-decision/], ['คำนวณแบตยังไง', /^[0-9.]+ model/],
  ['what does a typical day look like in January 2026', /^[0-9.]+ month-2026-01/], ['how is the battery simulated', /model/],
  ['where is the data from, how many panels', /overview/]]) {
  const t = (await call('solar_search', { query: q, k: 3 })).content[0].text; const top = t.split('\n')[0];
  assert.match(t, want, q); console.log(`PASS "${q}" -> ${top}`); }
const g = (await call('solar_get', { id: 'battery-decision' })).content[0].text; assert.match(g, /2 packs \(32 kWh\): [0-9.]+ kWh\/day/); console.log('PASS solar_get battery-decision has the 2-pack line');
const apr = (await call('solar_get', { id: 'month-2026-04' })).content[0].text; assert.match(apr, /April 2026/); console.log('PASS solar_get month-2026-04 (named month: get by id, small vectors blur month names)');
p.kill(); console.log('ALL PASS');
