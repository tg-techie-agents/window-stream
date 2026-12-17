// Invariants of the shipped page that the build must never lose: strict CSP, no network
// reference of any kind, no unfilled markers, everything inlined, no raw-HTML sinks.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeChecker } from './check.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const check = makeChecker();
const src = fs.readFileSync(path.join(root, 'dist', 'window-stream.html'), 'utf8');

check('no unfilled build markers', !/\/\*@[A-Z]+@\*\//.test(src));
const ext = src.match(/<[^>]*\s(?:src|href)\s*=\s*["'](?!data:|blob:|#)[^"']*/gi) || [];
check('no src/href attribute loads anything', ext.length === 0, ext.join(' '));
check('no <link>, <img>, <iframe>, <object>, <embed>', !/<(link|img|iframe|object|embed)\b/i.test(src));
const urls = (src.match(/https?:\/\/[^\s"'`)<]+/g) || []);
check('no absolute http(s) URLs in the page', urls.length === 0, urls.join(' '));

const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(src);
check('CSP present', !!csp);
if (csp) {
  const p = csp[1];
  check("CSP default-src 'none'", /default-src\s+'none'/.test(p), p);
  check('CSP names no network scheme or host', !/(https?:|wss?:|\*|\.com|\.net|\.org)/.test(p), p);
  check('CSP has no connect-src, frame-src or form-action escape hatch', !/(connect-src|frame-src|form-action)/.test(p), p);
  check("CSP does not allow 'unsafe-eval'", !/unsafe-eval/.test(p), p);
}
const jsText = [...src.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n');
check('no eval, document.write, innerHTML, or Function constructor', !/\b(eval|innerHTML|outerHTML|insertAdjacentHTML)\b|document\.write|new Function\b/.test(jsText));
check('no fetch, XMLHttpRequest, WebSocket, sendBeacon', !/\b(fetch|XMLHttpRequest|WebSocket|sendBeacon|EventSource)\b/.test(jsText));
check('no localStorage or cookies (nothing is kept between visits)', !/localStorage|sessionStorage|document\.cookie|indexedDB/.test(jsText));
check.done();
