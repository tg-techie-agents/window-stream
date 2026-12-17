// Minimal WebDriver BiDi client for Firefox (started with --remote-debugging-port).
// Exposes the same eval/waitFor shape as the CDP session in cdp.mjs.
import { sleep } from './cdp.mjs';

export async function connectFirefox(port = 9222) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/session`);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('BiDi websocket failed')); });
  let nextId = 0;
  const pending = new Map();
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  const send = (method, params = {}) => new Promise((res, rej) => {
    const id = ++nextId;
    pending.set(id, m => (m.type === 'error' ? rej(new Error(`${m.error}: ${m.message}`)) : res(m.result)));
    ws.send(JSON.stringify({ id, method, params }));
  });
  await send('session.new', { capabilities: {} });
  const tree = await send('browsingContext.getTree', {});
  const context = tree.contexts[0].context;

  const plain = v => {
    if (!v) return undefined;
    switch (v.type) {
      case 'undefined': case 'null': return undefined;
      case 'array': return v.value.map(plain);
      case 'object': return Object.fromEntries(v.value.map(([k, x]) => [k, plain(x)]));
      default: return v.value;
    }
  };
  const session = {
    send, context,
    async goto(url) { await send('browsingContext.navigate', { context, url, wait: 'complete' }); },
    // Runs an expression (may return a promise) with a user gesture, so getDisplayMedia is allowed.
    async eval(expression) {
      const r = await send('script.evaluate', { expression, target: { context }, awaitPromise: true, userActivation: true, resultOwnership: 'none' });
      if (r.type === 'exception') throw new Error('page exception: ' + (r.exceptionDetails.text));
      return plain(r.result);
    },
    async waitFor(expression, { timeoutMs = 60000, intervalMs = 500, label = expression } = {}) {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        const v = await session.eval(expression);
        if (v) return v;
        await sleep(intervalMs);
      }
      throw new Error(`timed out waiting for: ${label}`);
    },
    async close() { try { await Promise.race([send('session.end', {}), sleep(2000)]); } catch { /* already gone */ } ws.close(); },
  };
  return session;
}
