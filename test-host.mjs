// Real test of the higher-order host: souls load and unload while the server runs.
//   node test-host.mjs [catalog URL]   default: souls.json on GitHub Pages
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
assert.deepEqual(await names(), ['soul_catalog', 'soul_load', 'soul_unload', 'soul_loaded', 'soul_verify']); console.log('PASS start: 5 host tools, no soul worn');
console.log((await call('soul_catalog')).content[0].text.replace(/^/gm, '   '));

console.log((await call('soul_load', { soul: 'thai-food' })).content[0].text.replace(/^/gm, '   '));
gotChanged(); let n = await names(); assert.deepEqual(n.slice(5), ['food_list', 'food_search', 'food_get']);
console.log(`PASS soul_load thai-food -> list_changed sent, tools now ${n.length}`);
const s = (await call('food_search', { query: 'อยากกินอะไรเปรี้ยว ๆ เผ็ด ๆ มีกุ้ง', k: 1 })).content[0].text; assert.match(s, /tom-yum/); console.log('PASS food_search ->', s.split('\n')[0]);

await call('soul_load', { soul: 'static-docs' }); gotChanged(); n = await names(); assert.equal(n.length, 11);
console.log(`PASS soul_load static-docs -> two souls worn at once, tools now ${n.length}`);
assert.match((await call('search_docs', { query: 'prebuilt vectors', k: 1 })).content[0].text, /prebuilt-vectors/); console.log('PASS search_docs works next to food_search');

await call('soul_unload', { soul: 'thai-food' }); gotChanged(); n = await names(); assert.ok(!n.includes('food_search'));
console.log(`PASS soul_unload thai-food -> list_changed, tools now ${n.length}`);
const gone = await rpc('tools/call', { name: 'food_search', arguments: { query: 'x' } }); assert.ok(gone.error || gone.result?.isError); console.log(`PASS unloaded tool now answers an error (${gone.error ? 'JSON-RPC ' + gone.error.code : 'isError result'})`);
const nos = await rpc('tools/call', { name: 'soul_load', arguments: { soul: 'no-such-soul' } }); assert.ok(nos.error || nos.result?.isError); console.log('PASS unknown soul -> error, nothing changes');
p.kill(); console.log('\nALL PASS');
