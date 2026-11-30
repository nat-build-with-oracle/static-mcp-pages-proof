import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { embedMany, MODEL } from './lib.mjs';
const docs = readdirSync('content').filter(f => f.endsWith('.md')).sort().map(f => {
  const text = readFileSync('content/' + f, 'utf8').trim();
  return { id: f.replace(/\.md$/, ''), title: text.split('\n')[0].replace(/^#\s*/, ''), text };
});
const t0 = Date.now();
const { vectors: vs, engine } = await embedMany(docs.map(d => d.text), 'passage');
const vectors = Object.fromEntries(docs.map((d, i) => [d.id, vs[i].map(x => +x.toFixed(5))]));
const dim = Object.values(vectors)[0].length;
writeFileSync('docs/docs.json', JSON.stringify(docs, null, 1));
writeFileSync('docs/vectors.json', JSON.stringify({ model: MODEL, engine, dim, built: new Date().toISOString(), vectors }));
writeFileSync('docs/index.html', `<!doctype html><meta charset=utf-8><title>static-mcp-pages-proof</title><h1>static-mcp-pages-proof</h1><p>Public data for a tiny MCP. Vectors: ${MODEL} (${dim}-d, embedded on ${engine}), prebuilt. Files: <a href=docs.json>docs.json</a>, <a href=vectors.json>vectors.json</a>.<ul>${docs.map(d => `<li>${d.id}: ${d.title}`).join('')}</ul>`);
console.log(`built ${docs.length} docs, ${dim} dims, ${MODEL}, engine=${engine}, ${Date.now() - t0} ms`);
