// node build.mjs <soul dir> <out dir>
// soul dir = soul.json (name, title, tools, embed.model) + content/*.md
// out dir  = manifest.json + docs.json + vectors.json, ready for any static host
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { pickEmbedder } from './core/embedders.mjs';
const [soulDir, out] = process.argv.slice(2);
if (!soulDir || !out) { console.error('usage: node build.mjs <soul dir> <out dir>'); process.exit(2); }
const soul = JSON.parse(readFileSync(join(soulDir, 'soul.json'), 'utf8'));
const docs = readdirSync(join(soulDir, 'content')).filter(f => f.endsWith('.md')).sort().map(f => {
  const text = readFileSync(join(soulDir, 'content', f), 'utf8').trim();
  return { id: f.replace(/\.md$/, ''), title: text.split('\n')[0].replace(/^#\s*/, ''), text };
});
const e = await pickEmbedder(soul.embed.model);
const t0 = Date.now(); const vs = await e.embed(docs.map(d => d.text), 'passage');
const vectors = Object.fromEntries(docs.map((d, i) => [d.id, vs[i].map(x => +x.toFixed(5))]));
const dim = vs[0].length, built = new Date().toISOString();
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'docs.json'), JSON.stringify(docs, null, 1));
writeFileSync(join(out, 'vectors.json'), JSON.stringify({ model: soul.embed.model, engine: e.id, dim, built, vectors }));
const hasSkill = existsSync(join(soulDir, 'SKILL.md')); if (hasSkill) copyFileSync(join(soulDir, 'SKILL.md'), join(out, 'SKILL.md'));
writeFileSync(join(out, 'manifest.json'), JSON.stringify({ ...soul, count: docs.length, built, data: { docs: 'docs.json', vectors: 'vectors.json', ...(hasSkill && { skill: 'SKILL.md' }) } }, null, 1));
writeFileSync(join(out, 'index.html'), `<!doctype html><meta charset=utf-8><title>${soul.name}</title><h1>${soul.title}</h1><p>Static MCP soul <b>${soul.name}</b>: <a href=manifest.json>manifest.json</a>, <a href=docs.json>docs.json</a>, <a href=vectors.json>vectors.json</a> (${soul.embed.model}, ${dim}-d, built on ${e.id}).<ul>${docs.map(d => `<li>${d.id}: ${d.title}`).join('')}</ul>`);
console.log(`${soul.name}: ${docs.length} items, ${dim} dims, engine=${e.id}, ${Date.now() - t0} ms -> ${out}/manifest.json`);
