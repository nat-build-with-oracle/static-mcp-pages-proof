// Old hashed-trigram search vs the real semantic index, on paraphrase + Thai questions with a known answer.
import { readFileSync } from 'node:fs';
import { embed as tri, cosine } from './trigram.mjs';
import { pickEmbedder } from '../core/embedders.mjs';
const docs = JSON.parse(readFileSync('docs/docs.json')); const ix = JSON.parse(readFileSync('docs/vectors.json'));
const Q = JSON.parse(readFileSync('queries.json'));
const triIx = Object.fromEntries(docs.map(d => [d.id, tri(d.text)]));
const top = (qv, vecs) => docs.map(d => [cosine(qv, vecs[d.id]), d.id]).sort((a, b) => b[0] - a[0])[0];
let t = 0, s = 0; const E = await pickEmbedder(ix.model);
console.log(`index: ${ix.model} built on ${ix.engine}\n`);
for (const { q, want } of Q) {
  const [ts, tid] = top(tri(q), triIx);
  const [vector] = await E.embed([q], 'query'); const engine = E.id; const [ss, sid] = top(vector, ix.vectors);
  t += tid === want; s += sid === want;
  console.log(`${q}\n  want ${want}\n  trigram  ${tid === want ? 'OK  ' : 'MISS'} ${tid} (${ts.toFixed(3)})\n  semantic ${sid === want ? 'OK  ' : 'MISS'} ${sid} (${ss.toFixed(3)}) [${engine}]`);
}
console.log(`\nTOP-1 CORRECT: trigram ${t}/${Q.length}   semantic ${s}/${Q.length}`);
