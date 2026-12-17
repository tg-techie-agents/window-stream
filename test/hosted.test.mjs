// The artifact is static: serve dist/ with a plain file server under a nested path, load it in
// Chrome over http, and check that the page starts and that the browser asked the server for
// nothing but the document itself (the browser may also ask for /favicon.ico).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchChrome, attach } from './cdp.mjs';
import { makeChecker } from './check.mjs';

const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const check = makeChecker();
const seen = [];
const server = http.createServer((req, res) => {
  seen.push(req.url);
  const m = /^\/some\/nested\/path\/?(index\.html|pair\.html)?$/.exec(req.url.split('?')[0]);
  if (!m) { res.writeHead(404).end('not found'); return; }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(fs.readFileSync(path.join(dist, m[1] || 'index.html')));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const chrome = await launchChrome({ port: 9447, args: [], urls: [`http://127.0.0.1:${port}/some/nested/path/?hosted`] });
try {
  const s = await attach(chrome, '?hosted');
  await s.waitFor("document.documentElement.dataset.ready === '1'", { label: 'page started', timeoutMs: 15000 });
  check('page starts when hosted under a nested path over http', true);
  check('secure context over http://127.0.0.1', await s.eval('window.isSecureContext'));
  const extra = seen.filter(u => !/^\/some\/nested\/path\/\?hosted$/.test(u) && u !== '/favicon.ico');
  check('server was asked for nothing but the document', extra.length === 0, extra.join(' '));
} catch (e) { check('hosted load', false, e.message); }
finally { await chrome.close(); server.close(); }
check.done();
