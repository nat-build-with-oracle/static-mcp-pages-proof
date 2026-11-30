// Skills over MCP (extension io.modelcontextprotocol/skills, SEP-2640).
// A skill = one SKILL.md served at skill://<name>/SKILL.md. The listing carries the exact
// frontmatter and a sha256 digest + byte size of the file, so the client can verify what it loads.
import { createHash } from 'node:crypto';

export function frontmatter(md) {
  const m = md.match(/^---\n([\s\S]*?)\n---\n/);
  if (!m) throw new Error('SKILL.md must start with YAML frontmatter');
  const fm = {};
  for (const line of m[1].split('\n')) { const i = line.indexOf(':'); if (i > 0) fm[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^["']|["']$/g, ''); }
  if (!fm.name || !fm.description) throw new Error('frontmatter needs name and description');
  return fm;
}

export function skillEntry(md) {
  const fm = frontmatter(md);
  const bytes = Buffer.from(md, 'utf8');
  const uri = `skill://${fm.name}/SKILL.md`;
  return { uri, frontmatter: fm, resources: [{ uri, digest: 'sha256:' + createHash('sha256').update(bytes).digest('hex'), size: bytes.length }], text: md };
}
