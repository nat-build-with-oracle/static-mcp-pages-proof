import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { embed } from './lib.mjs';
const docs = readdirSync('content').filter(f => f.endsWith('.md')).sort().map(f => {
  const text = readFileSync('content/' + f, 'utf8').trim();
  return { id: f.replace(/\.md$/, ''), title: text.split('\n')[0].replace(/^#\s*/, ''), text };
});
writeFileSync('docs/docs.json', JSON.stringify(docs, null, 1));
writeFileSync('docs/vectors.json', JSON.stringify({ dim: 256, model: 'hashed-char-trigram', vectors: Object.fromEntries(docs.map(d => [d.id, embed(d.text).map(x => +x.toFixed(4))])) }));
writeFileSync('docs/index.html', `<!doctype html><meta charset=utf-8><title>static-mcp-pages-proof</title><h1>static-mcp-pages-proof</h1><p>Public data for a tiny MCP. Files: <a href=docs.json>docs.json</a>, <a href=vectors.json>vectors.json</a>.<ul>${docs.map(d => `<li>${d.id}: ${d.title}`).join('')}</ul>`);
console.log('built', docs.length, 'docs');
