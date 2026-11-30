// Transport: a DUAL-ERA stdio MCP server over a live handler set.
//   legacy (2025-11-25 and earlier): initialize handshake, unsolicited notifications/tools/list_changed.
//   modern (2026-07-28): stateless, every request carries _meta protocolVersion + clientCapabilities,
//     server/discover, resultType on every result, subscriptions/listen for change notifications,
//     multi round-trip requests (input_required) for elicitation, and the extensions
//     io.modelcontextprotocol/skills and io.modelcontextprotocol/tasks.
// The handler set h:
//   info {name, version}, instructions(), tools() -> Tool[],
//   call(name, args, ctx) -> text | { inputRequired: {inputRequests, requestState} }   (ctx: {modern, caps, inputResponses, requestState, signal, progress})
//   long(name) -> true if the tool may run as a task
//   skills?: { list() -> entries, get(uri) -> entry|null }   (entry: {uri, frontmatter, resources, text})
import { randomUUID } from 'node:crypto';

const MODERN = '2026-07-28';
const LEGACY = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const SUPPORTED = [MODERN, ...LEGACY];
const K = { version: 'io.modelcontextprotocol/protocolVersion', caps: 'io.modelcontextprotocol/clientCapabilities',
  server: 'io.modelcontextprotocol/serverInfo', sub: 'io.modelcontextprotocol/subscriptionId',
  skills: 'io.modelcontextprotocol/skills', tasks: 'io.modelcontextprotocol/tasks' };
const TRACE = process.env.STATIC_MCP_TRACE;        // file path: one line per incoming method (proof of what a client sends)

export function serveStdio(h, { input = process.stdin, output = process.stdout } = {}) {
  const send = msg => output.write(JSON.stringify({ jsonrpc: '2.0', ...msg }) + '\n');
  let legacy = null;                                // set by initialize: { caps }
  const subs = new Map();                           // subscriptions/listen id -> filter
  const tasks = new Map();                          // taskId -> task
  const trace = async (m, era, extra = '') => { if (TRACE) (await import('node:fs')).appendFileSync(TRACE, `${new Date().toISOString()} ${era} ${m}${extra}\n`); };

  const capabilities = () => ({
    tools: { listChanged: true },
    ...(h.skills && { resources: {} }),
    extensions: { ...(h.skills && { [K.skills]: {} }), [K.tasks]: {} },
  });

  // Tell the client the tool list changed: legacy = unsolicited; modern = only on a stream that asked for it.
  const toolsChanged = () => {
    if (legacy) send({ method: 'notifications/tools/list_changed' });
    for (const [id, f] of subs) if (f.toolsListChanged) send({ method: 'notifications/tools/list_changed', params: { _meta: { [K.sub]: id } } });
  };

  const taskView = t => ({ taskId: t.taskId, status: t.status, ...(t.statusMessage && { statusMessage: t.statusMessage }),
    createdAt: t.createdAt, lastUpdatedAt: t.lastUpdatedAt, ttlMs: t.ttlMs, pollIntervalMs: t.pollIntervalMs });

  function startTask(name, args, ctx) {
    const now = new Date().toISOString();
    const t = { taskId: randomUUID(), status: 'working', createdAt: now, lastUpdatedAt: now, ttlMs: 3600000, pollIntervalMs: 1000, ac: new AbortController() };
    const touch = patch => Object.assign(t, patch, { lastUpdatedAt: new Date().toISOString() });
    tasks.set(t.taskId, t);
    Promise.resolve().then(() => h.call(name, args, { ...ctx, signal: t.ac.signal, progress: m => touch({ statusMessage: m }) }))
      .then(text => { if (t.status === 'working') touch({ status: 'completed', result: { content: [{ type: 'text', text }], isError: false } }); },
            err => { if (t.status === 'working') touch({ status: 'failed', error: { code: -32603, message: String(err.message) } }); });
    setTimeout(() => tasks.delete(t.taskId), t.ttlMs).unref();
    return t;
  }

  async function handle(r) {
    const meta = r.params?._meta ?? {};
    const version = meta[K.version];
    const modern = !!version && r.method !== 'initialize';
    const era = modern ? 'modern' : 'legacy';
    trace(r.method, era, (r.method === 'tools/call' ? ` ${r.params?.name}` : '') + (process.env.STATIC_MCP_TRACE_CAPS ? ` caps=${JSON.stringify(meta['io.modelcontextprotocol/clientCapabilities'] ?? null)}` : ''));
    if (modern && !SUPPORTED.includes(version))
      return send({ id: r.id, error: { code: -32022, message: 'Unsupported protocol version', data: { supported: SUPPORTED, requested: version } } });
    const caps = modern ? (meta[K.caps] ?? {}) : (legacy?.caps ?? {});
    const shaped = modern || /^(skills|resources)\//.test(r.method);   // skills results are defined by the 2026 extension spec: always shape them that way
    const ok = (result, cache) => send({ id: r.id, result: shaped
      ? { resultType: 'complete', ...result, ...(cache !== undefined && { ttlMs: cache, cacheScope: 'private' }), ...(modern && { _meta: { ...result._meta, [K.server]: h.info } }) }
      : result });
    const fail = (code, message, data) => send({ id: r.id, error: { code, message, ...(data && { data }) } });

    switch (r.method) {
      case 'initialize': {
        legacy = { caps: r.params?.capabilities ?? {} };
        const v = LEGACY.includes(r.params?.protocolVersion) ? r.params.protocolVersion : LEGACY[0];
        return send({ id: r.id, result: { protocolVersion: v, capabilities: { tools: { listChanged: true }, ...(h.skills && { resources: {}, extensions: { [K.skills]: {} } }) },
          serverInfo: h.info, ...(h.instructions() && { instructions: h.instructions() }) } });
      }
      case 'server/discover':
        return ok({ supportedVersions: SUPPORTED, capabilities: capabilities(), ...(h.instructions() && { instructions: h.instructions() }) }, 60000);
      case 'ping': return ok({});
      case 'subscriptions/listen': {
        const want = r.params?.notifications ?? {};
        const agreed = { ...(want.toolsListChanged && { toolsListChanged: true }) };
        subs.set(r.id, agreed);                     // the request stays open; no response until the stream ends
        return send({ method: 'notifications/subscriptions/acknowledged', params: { _meta: { [K.sub]: r.id }, notifications: agreed } });
      }
      case 'tools/list': return ok({ tools: h.tools() }, 0);
      case 'tools/call': {
        const name = r.params?.name, args = r.params?.arguments ?? {};
        const ctx = { modern, caps, inputResponses: r.params?.inputResponses, requestState: r.params?.requestState };
        if (modern && h.long(name) && caps.extensions?.[K.tasks]) {
          const t = startTask(name, args, ctx);
          return send({ id: r.id, result: { resultType: 'task', ...taskView(t), _meta: { [K.server]: h.info } } });
        }
        try {
          const out = await h.call(name, args, ctx);
          if (out?.inputRequired) {
            if (!modern) return ok({ content: [{ type: 'text', text: out.legacyText }], isError: true });
            return send({ id: r.id, result: { resultType: 'input_required', ...out.inputRequired } });
          }
          return ok({ content: [{ type: 'text', text: out }], isError: false });
        } catch (e) { return ok({ content: [{ type: 'text', text: String(e.message) }], isError: true }); }
      }
      case 'tasks/get': {
        const t = tasks.get(r.params?.taskId); if (!t) return fail(-32602, `unknown task ${r.params?.taskId}`);
        return ok({ ...taskView(t), ...(t.result && { result: t.result }), ...(t.error && { error: t.error }) });
      }
      case 'tasks/cancel': {
        const t = tasks.get(r.params?.taskId); if (!t) return fail(-32602, `unknown task ${r.params?.taskId}`);
        if (t.status === 'working') { t.ac.abort(); Object.assign(t, { status: 'cancelled', lastUpdatedAt: new Date().toISOString() }); }
        return ok({});
      }
      case 'tasks/update': return ok({});
      case 'skills/list': if (!h.skills) break;
        return ok({ skills: (await h.skills.list()).map(({ text, ...e }) => e) }, 60000);
      case 'skills/get': { if (!h.skills) break;
        const e = await h.skills.get(r.params?.uri); if (!e) return fail(-32602, `No skill is served at ${r.params?.uri}`);
        const { text, ...skill } = e; return ok({ skill }, 60000); }
      case 'resources/list': if (!h.skills) break;
        return ok({ resources: (await h.skills.list()).map(e => ({ uri: e.uri, name: e.frontmatter.name, description: e.frontmatter.description, mimeType: 'text/markdown' })) }, 60000);
      case 'resources/read': { if (!h.skills) break;
        const e = (await h.skills.list()).find(x => x.uri === r.params?.uri) ?? await h.skills.get(r.params?.uri);
        if (!e) return fail(-32602, `Resource not found: ${r.params?.uri}`);
        return ok({ contents: [{ uri: e.uri, mimeType: 'text/markdown', text: e.text }] }, 60000); }
      case 'resources/templates/list': return ok({ resourceTemplates: [] }, 60000);
      case 'prompts/list': return ok({ prompts: [] }, 60000);
    }
    return fail(-32601, `method not found: ${r.method}`);
  }

  let buf = '';
  input.on('data', c => {
    buf += c; let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line) continue;
      const r = JSON.parse(line);
      if (r.method === 'notifications/cancelled') { subs.delete(r.params?.requestId); continue; }
      if (r.id === undefined) { trace(r.method, 'note'); continue; }
      handle(r).catch(e => send({ id: r.id, error: { code: -32603, message: String(e.message) } }));
    }
  });
  input.on('end', () => process.exit(0));
  return { toolsChanged };
}
