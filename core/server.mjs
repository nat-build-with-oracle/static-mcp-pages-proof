// Transport: a stdio JSON-RPC MCP server over a live tool table.
// The table can change while running; notify() tells the client to re-read tools/list.
export function serveStdio({ info, instructions, table, input = process.stdin, output = process.stdout }) {
  const send = msg => output.write(JSON.stringify({ jsonrpc: '2.0', ...msg }) + '\n');
  const notify = () => send({ method: 'notifications/tools/list_changed' });
  let buf = '';
  input.on('data', async c => {
    buf += c; let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line) continue;
      const r = JSON.parse(line); if (r.id === undefined) continue;          // notifications need no answer
      try {
        if (r.method === 'initialize') send({ id: r.id, result: { protocolVersion: r.params?.protocolVersion || '2025-06-18',
          capabilities: { tools: { listChanged: true } }, serverInfo: info, ...(instructions() && { instructions: instructions() }) } });
        else if (r.method === 'tools/list') send({ id: r.id, result: { tools: table.tools() } });
        else if (r.method === 'tools/call') {
          const h = table.handler(r.params.name); if (!h) throw new Error('unknown tool ' + r.params.name);
          send({ id: r.id, result: { content: [{ type: 'text', text: await h(r.params.arguments ?? {}) }] } });
        } else if (r.method === 'ping') send({ id: r.id, result: {} });
        else send({ id: r.id, error: { code: -32601, message: 'method not found' } });
      } catch (err) {
        r.method === 'tools/call' ? send({ id: r.id, result: { isError: true, content: [{ type: 'text', text: String(err.message) }] } })
          : send({ id: r.id, error: { code: -32603, message: String(err.message) } });
      }
    }
  });
  return { notify };
}
