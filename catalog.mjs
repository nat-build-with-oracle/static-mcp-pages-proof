// node catalog.mjs <out dir>: list every manifest.json under it into <out dir>/souls.json
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
const out = process.argv[2] ?? 'docs';
const found = [];
const walk = d => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (f === 'manifest.json') found.push(p); } };
walk(out);
const souls = found.sort().map(p => { const m = JSON.parse(readFileSync(p, 'utf8')); return { name: m.name, title: m.title, count: m.count, manifest: relative(out, p) }; });
writeFileSync(join(out, 'souls.json'), JSON.stringify({ souls }, null, 1));
// GitHub Pages runs Jekyll by default, which turns every .md into .html: SKILL.md would 404. Serve files as they are.
writeFileSync(join(out, '.nojekyll'), '');
console.log(`catalog: ${souls.map(s => s.name).join(', ')} -> ${out}/souls.json`);
