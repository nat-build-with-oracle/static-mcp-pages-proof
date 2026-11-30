// Same text, two engines: the ANE sidecar (int8 Core ML) vs transformers.js on CPU (q8 ONNX).
// The question that matters: does a public user (CPU query) get the same answer from an ANE-built index?
import { readFileSync } from 'node:fs';
import { AneEmbedder, CpuEmbedder, cosine } from '../core/embedders.mjs';
const M = 'intfloat/multilingual-e5-small', E = { ane: new AneEmbedder(M), cpu: new CpuEmbedder(M) };
const embedMany = async (texts, kind, eng) => ({ vectors: await E[eng].embed(texts, kind) });
const docs = JSON.parse(readFileSync('docs/docs.json')); const Q = JSON.parse(readFileSync('queries.json'));
const dt = docs.map(d => d.text), qt = Q.map(x => x.q);
const time = async f => { const t = Date.now(); const r = await f(); return [r.vectors, Date.now() - t]; };
await embedMany(['warm'], 'query', 'cpu'); // exclude model load from timing
const [dA, tdA] = await time(() => embedMany(dt, 'passage', 'ane')), [dC, tdC] = await time(() => embedMany(dt, 'passage', 'cpu'));
const [qA, tqA] = await time(() => embedMany(qt, 'query', 'ane')), [qC, tqC] = await time(() => embedMany(qt, 'query', 'cpu'));
const cos = [...dA.map((v, i) => cosine(v, dC[i])), ...qA.map((v, i) => cosine(v, qC[i]))];
console.log(`ANE vs CPU, same text: cosine min ${Math.min(...cos).toFixed(4)}  mean ${(cos.reduce((a, b) => a + b) / cos.length).toFixed(4)}  (n=${cos.length})`);
console.log(`time: docs ane ${tdA} ms / cpu ${tdC} ms   queries ane ${tqA} ms / cpu ${tqC} ms (${qt.length} each)`);
const top1 = (q, D) => D.map((v, i) => [cosine(q, v), i]).sort((a, b) => b[0] - a[0])[0][1];
for (const [name, qs, D] of [['ane query -> ane index', qA, dA], ['cpu query -> cpu index', qC, dC], ['cpu query -> ane index (public user)', qC, dA], ['ane query -> cpu index', qA, dC]]) {
  const ok = Q.filter((x, i) => docs[top1(qs[i], D)].id === x.want).length;
  console.log(`${name.padEnd(38)} top-1 correct ${ok}/${Q.length}`);
}
