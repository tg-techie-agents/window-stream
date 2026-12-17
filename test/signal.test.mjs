import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const Sig = createRequire(import.meta.url)('../src/signal.js');

const sdp = 'v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\n' + 'a=candidate:1 1 udp 2113937151 192.0.2.5 50000 typ host\r\n'.repeat(8);
let n = 0;
const t = async (name, fn) => { await fn(); n++; console.log('ok', name); };
const rejects = async (p, re) => assert.rejects(p, e => re.test(e.message));

await t('round trip, offer', async () => assert.equal(await Sig.decode(await Sig.encode('offer', sdp), 'offer'), sdp));
await t('round trip, answer', async () => assert.equal(await Sig.decode(await Sig.encode('answer', sdp), 'answer'), sdp));
await t('code is one line and shorter than the SDP', async () => {
  const c = await Sig.encode('offer', sdp);
  assert.match(c, /^WS1\.[A-Za-z0-9_-]+$/); assert.ok(c.length < sdp.length);
});
await t('survives pasted whitespace and line wraps', async () => {
  const c = await Sig.encode('offer', sdp);
  assert.equal(await Sig.decode('  ' + c.replace(/(.{40})/g, '$1\n') + ' \n', 'offer'), sdp);
});
await t('wrong direction is named', async () => {
  await rejects(Sig.decode(await Sig.encode('answer', sdp), 'offer'), /reply code/);
  await rejects(Sig.decode(await Sig.encode('offer', sdp), 'answer'), /sharing side/);
});
await t('not a code / empty / truncated / garbage', async () => {
  await rejects(Sig.decode('', 'offer'), /Paste the code/);
  await rejects(Sig.decode('hello world', 'offer'), /not a pairing code/);
  const c = await Sig.encode('offer', sdp);
  await rejects(Sig.decode(c.slice(0, c.length >> 1), 'offer'), /damaged or cut short/);
  await rejects(Sig.decode('WS1.@@@@', 'offer'), /characters/);
  await rejects(Sig.decode('WS1.AAAA', 'offer'), /damaged/);
});
await t('plain (uncompressed) codes decode', async () => {
  const b = Buffer.from(JSON.stringify({ v: 1, t: 'offer', s: sdp })).toString('base64url');
  assert.equal(await Sig.decode('WS1u.' + b, 'offer'), sdp);
});
await t('rejects other versions, non-SDP, oversize', async () => {
  const mk = o => 'WS1u.' + Buffer.from(JSON.stringify(o)).toString('base64url');
  await rejects(Sig.decode(mk({ v: 2, t: 'offer', s: sdp }), 'offer'), /different version/);
  await rejects(Sig.decode(mk({ v: 1, t: 'offer', s: 'nope' }), 'offer'), /valid session/);
  await rejects(Sig.decode(mk({ v: 1, t: 'offer', s: 'v=0' + 'x'.repeat(Sig.MAX_SDP) }), 'offer'), /valid session/);
});
await t('decompression bomb is cut off', async () => {
  const zlib = await import('node:zlib');
  const bomb = zlib.deflateRawSync(Buffer.alloc(50 * 1024 * 1024, 65)).toString('base64url');
  await rejects(Sig.decode('WS1.' + bomb, 'offer'), /far more|damaged/);
});
await t('slim drops only TCP candidates', async () => {
  const x = 'v=0\r\na=candidate:1 1 udp 2 198.51.100.1 5 typ host\r\na=candidate:2 1 tcp 1 198.51.100.1 9 typ host tcptype active\r\na=ice-ufrag:x\r\n';
  assert.equal(Sig.slim(x), 'v=0\r\na=candidate:1 1 udp 2 198.51.100.1 5 typ host\r\na=ice-ufrag:x\r\n');
});
console.log(n + ' passed');
