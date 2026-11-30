#!/usr/bin/env node
// Generic static MCP.
//   node mcp.mjs <manifest URL or path>      one soul, fixed (tools known at start)
//   node mcp.mjs --host [catalog URL] [souls to preload...]
//                                            higher-order: load / unload souls while running
// Dual-era: answers legacy initialize (2025-11-25) and modern per-request _meta (2026-07-28) with
// server/discover, skills (io.modelcontextprotocol/skills), tasks (io.modelcontextprotocol/tasks), elicitation via MRTR.
console.log = console.error;                   // stdout is reserved for JSON-RPC
const { openSource } = await import('./core/sources.mjs');
const { soulTools } = await import('./core/soul.mjs');
const { serveStdio } = await import('./core/server.mjs');
const { makeHost } = await import('./core/host.mjs');
const PAGES = 'https://nat-build-with-oracle.github.io/static-mcp-pages-proof/';
const args = process.argv.slice(2);

if (args[0] === '--host') {
  const catalogUrl = args[1] && /souls\.json$/.test(args[1]) ? args[1] : PAGES + 'souls.json';
  const preload = args.slice(1).filter(a => a !== catalogUrl);
  const host = makeHost({ catalogUrl, preload });
  await host.preload();
  const { toolsChanged } = serveStdio(host);
  host.setChanged(toolsChanged);
} else {
  const soul = args[0] ?? process.env.STATIC_MCP_SOUL
    ?? (process.env.STATIC_MCP_BASE ? new URL('manifest.json', process.env.STATIC_MCP_BASE.replace(/\/?$/, '/')).href : PAGES + 'manifest.json');
  const s = await soulTools(openSource(soul));
  serveStdio({ info: { name: s.name, version: s.version ?? '0.5.0' }, instructions: () => s.instructions,
    tools: () => s.tools, long: () => false, call: (n, a) => { const f = s.handlers[n]; if (!f) throw new Error('unknown tool ' + n); return f(a); } });
}
