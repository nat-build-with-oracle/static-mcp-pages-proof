// The GET-only layer, tested with plain GET (no MCP client): node test-static.mjs [base URL]
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
const BASE = (process.argv[2] ?? 'https://nat-build-with-oracle.github.io/static-mcp-pages-proof/').replace(/\/?$/, '/');
const live = /^https:\/\/.*github\.io/.test(BASE);
const get = async (u, o) => { const r = await fetch(u, o); return { r, text: await r.text() }; };
const ok = s => console.log('PASS', s);
console.log('base:', BASE);

// 1. llms.txt: every link answers 200
const { text: llms } = await get(BASE + 'llms.txt'); assert.match(llms, /^# Static MCP on GitHub Pages/);
const links = [...new Set([...llms.matchAll(/\]\((https?:\/\/[^)\s]+)\)/g)].map(m => m[1]))].filter(u => !u.includes('github.com/'));
const rel = u => u.replace('https://nat-build-with-oracle.github.io/static-mcp-pages-proof/', BASE);
for (const u of links) { const { r } = await get(rel(u)); assert.equal(r.status, 200, `${u} -> ${r.status}`); }
ok(`llms.txt: ${links.length} links, every one answers 200 over GET`);
const { text: sub } = await get(BASE + 'thai-food/llms.txt'); const sublinks = [...sub.matchAll(/\]\((https?:\/\/[^)\s]+)\)/g)].map(m => rel(m[1]));
for (const u of sublinks) assert.equal((await get(u)).r.status, 200, u); ok(`thai-food/llms.txt: ${sublinks.length} links, all 200`);

// 2. llms-full.txt carries the text of every item
const { text: full } = await get(BASE + 'llms-full.txt');
for (const [dir, file] of [['', 'docs.json'], ['thai-food/', 'docs.json']]) for (const d of JSON.parse((await get(BASE + dir + file)).text)) assert.ok(full.includes(d.text), `${d.id} in llms-full.txt`);
ok('llms-full.txt contains the full text of all 14 items');

// 3. skills discovery index: digests match the bytes served, names match folders
const idx = JSON.parse((await get(BASE + '.well-known/agent-skills/index.json')).text);
assert.equal(idx.$schema, 'https://schemas.agentskills.io/discovery/0.2.0/schema.json');
assert.deepEqual(idx.skills.map(s => s.name), ['home-solar', 'soul-host', 'static-docs', 'thai-food']);
for (const s of idx.skills) {
  assert.deepEqual(Object.keys(s).sort(), ['description', 'digest', 'name', 'type', 'url']);
  const { r, text } = await get(rel(s.url)); assert.equal(r.status, 200);
  assert.equal(s.digest, 'sha256:' + createHash('sha256').update(Buffer.from(text, 'utf8')).digest('hex'), `digest of ${s.name}`);
  assert.match(text, new RegExp(`^---\\nname: ${s.name}\\n`)); assert.ok(s.url.endsWith(`/${s.name}/SKILL.md`));
}
ok(`agent-skills index: ${idx.skills.map(s => s.name).join(', ')}; every sha256 matches the bytes GET returns`);

// 4. Server Card validates against the official schema, and lists no remote endpoint
const card = JSON.parse((await get(BASE + 'server-card.json')).text);
const ajv = new Ajv2020({ strict: false }); addFormats(ajv);
const schema = JSON.parse(readFileSync(new URL('./proof/server-card.schema.json', import.meta.url), 'utf8'));
const validate = ajv.compile({ $ref: '#/$defs/ServerCard', $defs: schema.$defs });
assert.ok(validate(card), JSON.stringify(validate.errors)); assert.equal(card.remotes, undefined);
ok(`server-card.json valid against the official schema (name ${card.name}, v${card.version}, no remotes)`);

// 5. the honest limit: this host does not accept POST
if (live) { const { r } = await get(BASE, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"jsonrpc":"2.0","id":1,"method":"server/discover"}' });
  assert.equal(r.status, 405); ok('POST -> 405: confirms there is no remote MCP endpoint (the card does not pretend there is)');
  assert.equal((await get(BASE + 'llms.txt')).r.headers.get('access-control-allow-origin'), '*'); ok('GET answers with access-control-allow-origin: * (browser agents can read it)'); }
console.log('\nALL PASS');
