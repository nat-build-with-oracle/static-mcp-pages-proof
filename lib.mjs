// Shared by build.mjs and mcp.mjs. One model, two engines that give the same vectors:
//   ane: the Apple Neural Engine sidecar (int8 Core ML, e5-small) at STATIC_MCP_EMBED_URL, if it answers;
//   cpu: transformers.js running the same model on any machine (downloads it once, ~118 MB, then cached).
// Model: intfloat/multilingual-e5-small, mean pooling, L2-normalised, "query: " / "passage: " prefixes.
export const MODEL = 'intfloat/multilingual-e5-small';
const CPU_MODEL = 'Xenova/multilingual-e5-small'; // ONNX export of the same weights
const ANE_URL = (process.env.STATIC_MCP_EMBED_URL ?? 'http://127.0.0.1:18492').replace(/\/$/, '');
const WANT = process.env.STATIC_MCP_ENGINE ?? 'auto'; // auto | ane | cpu

const norm = v => { const n = Math.hypot(...v) || 1; return Array.from(v, x => x / n); };

let aneOk; // undefined = not checked yet
async function aneUp() {
  if (WANT === 'cpu' || ANE_URL === 'off') return false;
  if (aneOk !== undefined) return aneOk;
  try { aneOk = (await fetch(ANE_URL + '/health', { signal: AbortSignal.timeout(1500) })).ok; } catch { aneOk = false; }
  if (!aneOk && WANT === 'ane') throw new Error(`ANE sidecar not answering at ${ANE_URL}`);
  return aneOk;
}

async function embedAne(texts, kind) {
  // the sidecar adds the e5 prefix itself (kind query|doc)
  const r = await fetch(ANE_URL + '/embed', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ texts, kind: kind === 'query' ? 'query' : 'doc' }), signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`ANE /embed -> ${r.status}`);
  const { dim, b64 } = await r.json();
  const f = new Float32Array(Uint8Array.from(Buffer.from(b64, 'base64')).buffer);
  return texts.map((_, i) => norm(f.subarray(i * dim, (i + 1) * dim)));
}

let cpu;
async function embedCpu(texts, kind) {
  cpu ??= import('@huggingface/transformers').then(({ pipeline }) => pipeline('feature-extraction', CPU_MODEL, { dtype: 'q8' }));
  const ext = await cpu;
  const pre = kind === 'query' ? 'query: ' : 'passage: ';
  const out = [];
  for (const t of texts) out.push(norm((await ext(pre + t, { pooling: 'mean', normalize: true })).data));
  return out;
}

// -> { vectors: number[][], engine: 'ane' | 'cpu' }
export async function embedMany(texts, kind = 'query', engine = WANT) {
  if (engine === 'cpu') return { vectors: await embedCpu(texts, kind), engine: 'cpu' };
  if (engine === 'ane' || await aneUp()) return { vectors: await embedAne(texts, kind), engine: 'ane' };
  return { vectors: await embedCpu(texts, kind), engine: 'cpu' };
}
export async function embed(text, kind = 'query', engine) {
  const { vectors, engine: e } = await embedMany([text], kind, engine);
  return { vector: vectors[0], engine: e };
}
// load whichever engine will answer, so the first search is quick
export async function warm() { if (!(await aneUp())) await embedCpu(['warm up'], 'query'); }
export const cosine = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
