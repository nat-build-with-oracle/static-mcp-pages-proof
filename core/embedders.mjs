// Embedder interface:  { id: string, model: string, embed(texts: string[], kind: 'query'|'passage') -> number[][] }
// Every implementation returns L2-normalised vectors for the SAME model, so they are interchangeable.
export const MODELS = {
  // model id (stored in the manifest)  -> how each engine runs it
  'intfloat/multilingual-e5-small': { cpu: 'Xenova/multilingual-e5-small', ane: 'e5-small', query: 'query: ', passage: 'passage: ' },
};
const norm = v => { const n = Math.hypot(...v) || 1; return Array.from(v, x => x / n); };

export class AneEmbedder {            // Apple Neural Engine sidecar (int8 Core ML) over HTTP on 127.0.0.1
  constructor(model, url = process.env.STATIC_MCP_EMBED_URL ?? 'http://127.0.0.1:18492') { this.model = model; this.url = url.replace(/\/$/, ''); this.id = 'ane'; }
  async available() {
    if (!MODELS[this.model]?.ane || this.url === 'off') return false;
    try { const h = await (await fetch(this.url + '/health', { signal: AbortSignal.timeout(1500) })).json(); return !!h.ok && String(h.model).startsWith(MODELS[this.model].ane); } catch { return false; }
  }
  async embed(texts, kind) {          // the sidecar adds the model's prefix itself
    const r = await fetch(this.url + '/embed', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ texts, kind: kind === 'query' ? 'query' : 'doc' }), signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error(`ANE /embed -> ${r.status}`);
    const { dim, b64 } = await r.json(); const f = new Float32Array(Uint8Array.from(Buffer.from(b64, 'base64')).buffer);
    return texts.map((_, i) => norm(f.subarray(i * dim, (i + 1) * dim)));
  }
}

export class CpuEmbedder {            // transformers.js, any machine; downloads the ONNX model once
  constructor(model) { this.model = model; this.id = 'cpu'; }
  async available() { return !!MODELS[this.model]?.cpu; }
  async embed(texts, kind) {
    const m = MODELS[this.model];
    this.ext ??= import('@huggingface/transformers').then(({ pipeline }) => pipeline('feature-extraction', m.cpu, { dtype: 'q8' }));
    const ext = await this.ext; const out = [];
    for (const t of texts) out.push(norm((await ext(m[kind] + t, { pooling: 'mean', normalize: true })).data));
    return out;
  }
}

// Pick the first engine that can run this model. STATIC_MCP_ENGINE=ane|cpu forces one.
export async function pickEmbedder(model, want = process.env.STATIC_MCP_ENGINE ?? 'auto') {
  if (!MODELS[model]) throw new Error(`unknown embedding model ${model}; known: ${Object.keys(MODELS).join(', ')}`);
  const order = want === 'auto' ? [new AneEmbedder(model), new CpuEmbedder(model)] : [want === 'ane' ? new AneEmbedder(model) : new CpuEmbedder(model)];
  for (const e of order) if (await e.available()) return e;
  throw new Error(`no engine can run ${model} (wanted ${want})`);
}
export const cosine = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
