// shared by build.mjs and mcp.mjs: same hashing = same vectors
export const DIM = 256;
export function embed(text) {
  const t = ' ' + text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' ';
  const v = new Float64Array(DIM);
  for (let i = 0; i + 3 <= t.length; i++) {
    let h = 2166136261;
    for (const c of t.slice(i, i + 3)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; }
    v[h % DIM] += 1;
  }
  let n = Math.sqrt(v.reduce((a, x) => a + x * x, 0)) || 1;
  return Array.from(v, x => x / n);
}
export const cosine = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
