#!/usr/bin/env node
// Generic static MCP. One body, any soul:
//   node mcp.mjs [manifest URL or path]        (or STATIC_MCP_SOUL=...)
// Default soul: the docs of this repo on GitHub Pages.
console.log = console.error;                   // stdout is reserved for JSON-RPC
const { openSource } = await import('./core/sources.mjs');
const { serve } = await import('./core/server.mjs');
const soul = process.argv[2] ?? process.env.STATIC_MCP_SOUL
  ?? (process.env.STATIC_MCP_BASE ? new URL('manifest.json', process.env.STATIC_MCP_BASE.replace(/\/?$/, '/')).href : null)
  ?? 'https://nat-build-with-oracle.github.io/static-mcp-pages-proof/manifest.json';
await serve(openSource(soul));
