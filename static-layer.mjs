// node static-layer.mjs <out dir>
// The GET-only layer: everything an agent can use with plain HTTP GET, no MCP client and no server.
//   llms.txt / llms-full.txt      what is here, and all the text (llms.txt convention)
//   <soul>/md/<id>.md             the raw markdown of every item
//   <soul>/llms.txt               the same, per soul
//   server-card.json              MCP Server Card (SEP-2127): identity + repo; NO remotes, because nothing here accepts POST
//   .well-known/agent-skills/     skills discovery index (Cloudflare draft 0.2.0) + every SKILL.md, with sha256 digests
// Run after build.mjs and catalog.mjs.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';

const out = process.argv[2] ?? 'docs';
const BASE = process.env.STATIC_MCP_PUBLIC_BASE ?? 'https://nat-build-with-oracle.github.io/static-mcp-pages-proof/';
const REPO = 'https://github.com/nat-build-with-oracle/static-mcp-pages-proof';
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const put = (rel, body) => { const p = join(out, rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, body); };
const sha = s => 'sha256:' + createHash('sha256').update(Buffer.from(s, 'utf8')).digest('hex');
const url = rel => new URL(rel, BASE).href;

const { souls } = JSON.parse(readFileSync(join(out, 'souls.json'), 'utf8'));
const loaded = souls.map(s => {
  const dir = s.manifest.replace(/manifest\.json$/, '');            // '' for the root soul, 'thai-food/' for the others
  const m = JSON.parse(readFileSync(join(out, s.manifest), 'utf8'));
  const docs = JSON.parse(readFileSync(join(out, dir, m.data.docs), 'utf8'));
  const skill = m.data.skill ? readFileSync(join(out, dir, m.data.skill), 'utf8') : null;
  return { ...s, dir, m, docs, skill };
});

// 1. raw markdown + per-soul llms.txt
for (const s of loaded) {
  for (const d of s.docs) put(`${s.dir}md/${d.id}.md`, d.text + '\n');
  put(`${s.dir}llms.txt`, `# ${s.m.title}\n\n> ${s.m.instructions ?? s.m.title}\n\n## Items\n\n` +
    s.docs.map(d => `- [${d.title}](${url(`${s.dir}md/${d.id}.md`)}): ${d.text.split('\n').slice(1).join(' ').slice(0, 110).trim()}`).join('\n') + '\n\n' +
    `## Data\n\n- [manifest.json](${url(s.dir + 'manifest.json')}): the soul manifest\n- [docs.json](${url(s.dir + 'docs.json')}): all items as JSON\n- [vectors.json](${url(s.dir + 'vectors.json')}): prebuilt vectors (${s.m.embed.model})\n`);
}

// 2. skills: copies under /.well-known/agent-skills/ + the discovery index
const skillList = [];
const hostSkill = readFileSync('skills/soul-host/SKILL.md', 'utf8');
const addSkill = md => {
  const name = md.match(/^name:\s*(.+)$/m)[1].trim(), description = md.match(/^description:\s*(.+)$/m)[1].trim();
  put(`.well-known/agent-skills/${name}/SKILL.md`, md);
  skillList.push({ name, type: 'skill-md', description, url: url(`.well-known/agent-skills/${name}/SKILL.md`), digest: sha(md) });
};
addSkill(hostSkill);
for (const s of loaded) if (s.skill) addSkill(s.skill);
skillList.sort((a, b) => a.name.localeCompare(b.name));
put('.well-known/agent-skills/index.json', JSON.stringify({ $schema: 'https://schemas.agentskills.io/discovery/0.2.0/schema.json', skills: skillList }, null, 2));

// 3. Server Card: identity only. A card describes REMOTE endpoints; Pages answers GET only, so there are none to list.
put('server-card.json', JSON.stringify({
  $schema: 'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json',
  name: 'io.github.nat-build-with-oracle/static-mcp-pages-proof',
  title: 'Static MCP on GitHub Pages',
  description: 'Semantic search over souls (datasets) published as static files; the MCP server runs locally.',
  version: pkg.version,
  repository: { source: 'github', url: REPO },
  websiteUrl: BASE,
  _meta: { 'io.github.nat-build-with-oracle/static-mcp-pages-proof': {
    remotes: 'none: this host answers GET only (POST returns 405), so there is no remote MCP endpoint',
    run: `node mcp-sdk.mjs   # or: node mcp.mjs --host ; stdio, from ${REPO}`,
    souls: url('souls.json'), skills: url('.well-known/agent-skills/index.json'), llms: url('llms.txt') } },
}, null, 2));

// 4. root llms.txt + llms-full.txt
put('llms.txt', `# Static MCP on GitHub Pages\n\n> Souls (datasets) with prebuilt multilingual vectors, published as static files. An MCP server that searches them runs on your machine (stdio); this site never runs code and answers GET only.\n\n` +
  `## Read without MCP (plain GET)\n\n` + loaded.map(s => `- [${s.m.title}](${url(s.dir + 'llms.txt')}): ${s.docs.length} items, raw markdown under ${url(s.dir + 'md/')}`).join('\n') + `\n- [llms-full.txt](${url('llms-full.txt')}): every item of every soul in one file\n\n` +
  `## Skills (GET discovery)\n\n- [agent-skills index](${url('.well-known/agent-skills/index.json')}): ${skillList.map(k => k.name).join(', ')}, each with a sha256 digest\n\n` +
  `## MCP (run locally)\n\n- [server-card.json](${url('server-card.json')}): MCP Server Card (identity only; no remote endpoint)\n- [souls.json](${url('souls.json')}): the catalog the host loads\n- [Source and README](${REPO}): \`node mcp-sdk.mjs\` (official SDK v2) or \`node mcp.mjs --host\`\n\n` +
  `## Limits\n\n- POST returns 405: this is not a remote MCP server, so claude.ai custom connectors and Codex cloud cannot connect to it as one.\n- Searching by meaning needs the query embedded (multilingual-e5-small), which a static file cannot do; use the local MCP, or read llms-full.txt and search it yourself.\n`);
put('llms-full.txt', loaded.map(s => `# ${s.m.title}  (${url(s.dir + 'llms.txt')})\n\n` + s.docs.map(d => `${d.text}\n\n<!-- ${url(`${s.dir}md/${d.id}.md`)} -->`).join('\n\n')).join('\n\n---\n\n') + '\n');

console.log(`static layer: ${loaded.length} souls, ${loaded.reduce((n, s) => n + s.docs.length, 0)} items, ${skillList.length} skills -> ${out}/{llms.txt,llms-full.txt,server-card.json,.well-known/agent-skills/}`);
