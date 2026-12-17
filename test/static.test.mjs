// Invariants of the shipped page that the build must never lose: strict CSP, no network
// reference of any kind, no unfilled markers, everything inlined, no raw-HTML sinks.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeChecker } from './check.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const check = makeChecker();
for (const name of ['index.html', 'pair.html']) {
const src = fs.readFileSync(path.join(root, 'dist', name), 'utf8');
const T = name + ': ';

check(T + 'every script is inline (no src), so the page needs nothing else', !/<script[^>]*\ssrc=/i.test(src) && /<script[^>]*>[^<]/.test(src));
const ext = src.match(/<(?!a\b)[^>]*\s(?:src|href)\s*=\s*["'](?!data:|blob:|#)[^"']*/gi) || [];
check(T + 'no src/href attribute loads anything', ext.length === 0, ext.join(' '));
const links = [...src.matchAll(/<a\b[^>]*\shref\s*=\s*["']([^"']*)/gi)].map(m => m[1]);
check(T + 'links go only to the other page of this site (relative)', links.every(h => /^(\.\/|pair\.html$|index\.html$|\.\/?$)/.test(h)), links.join(' '));
check(T + 'no <link>, <img>, <iframe>, <object>, <embed>', !/<(link|img|iframe|object|embed)\b/i.test(src));
const urls = (src.match(/https?:\/\/[^\s"'`)<]+/g) || []);
check(T + 'no absolute http(s) URLs in the page', urls.length === 0, urls.join(' '));

const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(src);
check(T + 'CSP present', !!csp);
if (csp) {
  const p = csp[1];
  check("CSP default-src 'none'", /default-src\s+'none'/.test(p), p);
  check(T + 'CSP names no network scheme or host', !/(https?:|wss?:|\*|\.com|\.net|\.org)/.test(p), p);
  check(T + 'CSP has no connect-src, frame-src or form-action escape hatch', !/(connect-src|frame-src|form-action)/.test(p), p);
  check("CSP does not allow 'unsafe-eval'", !/unsafe-eval/.test(p), p);
}
const jsText = [...src.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n');
check(T + 'no eval, document.write, innerHTML, or Function constructor', !/\b(eval|innerHTML|outerHTML|insertAdjacentHTML)\b|document\.write|new Function\b/.test(jsText));
check(T + 'no fetch, XMLHttpRequest, WebSocket, sendBeacon', !/\b(fetch|XMLHttpRequest|WebSocket|sendBeacon|EventSource)\b/.test(jsText));
check(T + 'no localStorage or cookies (nothing is kept between visits)', !/localStorage|sessionStorage|document\.cookie|indexedDB/.test(jsText));


if (name === 'index.html') {
  check(T + 'the view page has no WebRTC and no pairing code at all', !/RTCPeerConnection|RTCRtpSender|CompressionStream|WS1\./.test(jsText));
  check(T + 'the view page is small (under 8 kB)', src.length < 8 * 1024, String(src.length));
}
}
check.done();
