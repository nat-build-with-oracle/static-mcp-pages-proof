// v0.5: the 2026-07-28 features, tested over real stdio JSON-RPC against `node mcp.mjs --host <catalog>`.
//   node test-modern.mjs [catalog URL]
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const CAT = process.argv[2] ?? 'https://nat-build-with-oracle.github.io/static-mcp-pages-proof/souls.json';
const SDK = process.env.STATIC_MCP_ENTRY === 'mcp-sdk.mjs';   // the official-SDK entry point has no high-level Tasks API (SDK 2.4)
const V = '2026-07-28';
const META = (caps = {}) => ({ 'io.modelcontextprotocol/protocolVersion': V, 'io.modelcontextprotocol/clientInfo': { name: 'test-modern', version: '1' }, 'io.modelcontextprotocol/clientCapabilities': caps });

function server() {
  const p = spawn('node', (process.env.STATIC_MCP_ENTRY ?? 'mcp.mjs') === 'mcp-sdk.mjs' ? ['mcp-sdk.mjs', CAT] : ['mcp.mjs', '--host', CAT], { stdio: ['pipe', 'pipe', 'inherit'] });
  let buf = '', id = 0; const wait = new Map(), notes = [];
  p.stdout.on('data', c => { buf += c; let i; while ((i = buf.indexOf('\n')) >= 0) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
    if (m.id !== undefined && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); } else notes.push(m); } });
  const raw = (method, params, keep) => { const n = ++id; const pr = keep ? null : new Promise(r => wait.set(n, r)); p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: n, method, params }) + '\n'); return pr ?? n; };
  const rpc = (method, params = {}, caps) => raw(method, { ...params, _meta: META(caps) });
  return { raw, rpc, notes, kill: () => p.kill() };
}
const ok = s => console.log('PASS', s);
const text = r => r.result.content[0].text;
const until = async (f, ms = 30000) => { const t = Date.now(); while (!(await f())) { if (Date.now() - t > ms) throw new Error('timeout'); await new Promise(r => setTimeout(r, 100)); } };
console.log('catalog:', CAT);

// 1. Era: modern discover + legacy initialize on separate processes
{ const s = server();
  const d = await s.rpc('server/discover');
  assert.equal(d.result.resultType, 'complete'); assert.ok(d.result.supportedVersions.includes(V));
  assert.deepEqual(Object.keys(d.result.capabilities.extensions).sort(), SDK ? ['io.modelcontextprotocol/skills'] : ['io.modelcontextprotocol/skills', 'io.modelcontextprotocol/tasks']);
  assert.ok(d.result.capabilities.resources && typeof d.result.ttlMs === 'number' && d.result.cacheScope);
  assert.equal(d.result._meta['io.modelcontextprotocol/serverInfo'].name, 'soul-host');
  ok(`server/discover: versions ${d.result.supportedVersions.join(', ')}; extensions ${Object.keys(d.result.capabilities.extensions).map(k => k.split('/')[1]).join(' + ')}; resultType complete, ttlMs ${d.result.ttlMs}`);
  const bad = await s.raw('tools/list', { _meta: { ...META(), 'io.modelcontextprotocol/protocolVersion': '1900-01-01' } });
  assert.equal(bad.error.code, -32022); assert.deepEqual(bad.error.data.requested, '1900-01-01'); ok('unknown protocol version -> -32022 UnsupportedProtocolVersion with the supported list');
  s.kill(); }
{ const s = server();
  const i = await s.raw('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'old', version: '1' } });
  assert.equal(i.result.protocolVersion, '2025-11-25'); assert.equal(i.result.resultType, undefined);
  const t = await s.raw('tools/list', {}); assert.equal(t.result.tools.length, 5); ok('legacy client: initialize 2025-11-25 still works, 5 host tools, no resultType (dual-era)');
  s.kill(); }

// 2. subscriptions/listen + list_changed tagged with the subscription id
{ const s = server();
  const subId = s.raw('subscriptions/listen', { _meta: META(), notifications: { toolsListChanged: true } }, true);
  await until(() => s.notes.some(n => n.method === 'notifications/subscriptions/acknowledged'));
  const ack = s.notes.find(n => n.method === 'notifications/subscriptions/acknowledged');
  assert.equal(ack.params._meta['io.modelcontextprotocol/subscriptionId'], subId); ok(`subscriptions/listen -> acknowledged, subscriptionId ${subId}, toolsListChanged ${ack.params.notifications.toolsListChanged}`);
  const r = await s.rpc('tools/call', { name: 'soul_load', arguments: { soul: 'thai-food' } });
  assert.equal(r.result.resultType, 'complete'); await until(() => s.notes.some(n => n.method === 'notifications/tools/list_changed'));
  const ch = s.notes.find(n => n.method === 'notifications/tools/list_changed');
  assert.equal(ch.params._meta['io.modelcontextprotocol/subscriptionId'], subId); ok('soul_load -> notifications/tools/list_changed on the subscription stream (tagged)');
  const tl = await s.rpc('tools/list'); assert.ok(tl.result.tools.some(t => t.name === 'food_search')); assert.equal(tl.result.resultType, 'complete');
  assert.equal(typeof tl.result.ttlMs, 'number'); assert.ok(['public', 'private'].includes(tl.result.cacheScope));   // required on tools/list by 2026-07-28 (was dropped when ttlMs was 0) ok(`tools/list now ${tl.result.tools.length} tools incl. food_search`);
  s.kill(); }

// 3. Skills over MCP
{ const s = server();
  const l = await s.rpc('skills/list');
  const names = l.result.skills.map(k => k.frontmatter.name); assert.deepEqual(names, ['soul-host', 'home-solar', 'static-docs', 'thai-food']);
  for (const k of l.result.skills) {
    assert.equal(k.uri, `skill://${k.frontmatter.name}/SKILL.md`);
    const rd = await s.rpc('resources/read', { uri: k.uri }); const body = rd.result.contents[0].text;
    const bytes = Buffer.from(body, 'utf8');
    assert.equal(k.resources[0].digest, 'sha256:' + createHash('sha256').update(bytes).digest('hex')); assert.equal(k.resources[0].size, bytes.length);
  }
  ok(`skills/list -> ${names.join(', ')}; every resources/read matches its sha256 digest and size`);
  const g = await s.rpc('skills/get', { uri: 'skill://thai-food/SKILL.md' }); assert.equal(g.result.skill.frontmatter.name, 'thai-food'); ok('skills/get skill://thai-food/SKILL.md -> entry');
  const u = await s.rpc('skills/get', { uri: 'skill://nope/SKILL.md' }); assert.equal(u.error.code, -32602); ok('unknown skill -> -32602');
  s.kill(); }

// 4. Tasks
if (!SDK) { const s = server(); const T = { extensions: { 'io.modelcontextprotocol/tasks': {} } };
  const c = await s.rpc('tools/call', { name: 'soul_verify', arguments: { soul: 'thai-food' } }, T);
  assert.equal(c.result.resultType, 'task'); assert.equal(c.result.status, 'working'); assert.ok(c.result.pollIntervalMs > 0);
  ok(`tools/call soul_verify with tasks capability -> resultType task, taskId ${c.result.taskId.slice(0, 8)}, poll ${c.result.pollIntervalMs} ms`);
  let g, polls = 0; do { await new Promise(r => setTimeout(r, c.result.pollIntervalMs / 4)); g = await s.rpc('tasks/get', { taskId: c.result.taskId }, T); polls++; } while (g.result.status === 'working');
  assert.equal(g.result.status, 'completed'); assert.match(g.result.result.content[0].text, /OK, index matches/);
  ok(`tasks/get x${polls} -> completed, result inline: ${g.result.result.content[0].text.split('\n').pop()}`);
  const sync = await s.rpc('tools/call', { name: 'soul_verify', arguments: { soul: 'static-docs' } });
  assert.equal(sync.result.resultType, 'complete'); ok('same tool without the tasks capability -> plain result (never a task to a client that did not ask)');
  const c2 = await s.rpc('tools/call', { name: 'soul_verify', arguments: { soul: 'static-docs', engine: 'cpu' } }, T);
  await s.rpc('tasks/cancel', { taskId: c2.result.taskId }, T); const g2 = await s.rpc('tasks/get', { taskId: c2.result.taskId }, T);
  assert.equal(g2.result.status, 'cancelled'); ok('tasks/cancel -> cancelled');
  const g3 = await s.rpc('tasks/get', { taskId: 'nope' }, T); assert.equal(g3.error.code, -32602); ok('unknown taskId -> -32602');
  s.kill(); }

// 5. Elicitation through multi round-trip requests
{ const s = server(); const E = { elicitation: { form: {} } };
  const unlisted = new URL('thai-food/manifest.json', CAT).href.replace('thai-food/manifest.json', 'thai-food/./manifest.json');
  const a = await s.rpc('tools/call', { name: 'soul_load', arguments: { soul: unlisted } }, E);
  assert.equal(a.result.resultType, 'input_required'); const req = a.result.inputRequests.confirm_unlisted;
  assert.equal(req.method, 'elicitation/create'); assert.equal(req.params.mode, 'form'); assert.ok(a.result.requestState);
  ok('soul_load of an unlisted URL -> input_required, inputRequests.confirm_unlisted = elicitation/create (form), requestState signed');
  const tamper = await s.rpc('tools/call', { name: 'soul_load', arguments: { soul: unlisted }, inputResponses: { confirm_unlisted: { action: 'accept', content: { load: true } } }, requestState: a.result.requestState.slice(0, -2) + 'xx' }, E);
  assert.ok(tamper.result?.isError === true || tamper.error); assert.doesNotMatch(JSON.stringify(tamper), /loaded thai-food/); ok(`retry with a tampered requestState -> refused (${tamper.error ? 'JSON-RPC ' + tamper.error.code : 'isError result'})`);
  const no = await s.rpc('tools/call', { name: 'soul_load', arguments: { soul: unlisted }, inputResponses: { confirm_unlisted: { action: 'decline' } }, requestState: a.result.requestState }, E);
  assert.match(text(no), /not loaded/); ok('retry with decline -> not loaded');
  const yes = await s.rpc('tools/call', { name: 'soul_load', arguments: { soul: unlisted }, inputResponses: { confirm_unlisted: { action: 'accept', content: { load: true } } }, requestState: a.result.requestState }, E);
  assert.match(text(yes), /loaded thai-food/); ok('retry with accept + load:true -> loaded');
  const nocap = await s.rpc('tools/call', { name: 'soul_load', arguments: { soul: unlisted } });
  assert.ok(nocap.result?.isError === true || nocap.error, 'refused'); assert.doesNotMatch(JSON.stringify(nocap), /loaded thai-food/); ok(`client without elicitation -> refused (${nocap.error ? 'JSON-RPC ' + nocap.error.code : 'isError result'}), never loaded silently`);
  s.kill(); }
console.log('\nALL PASS');
