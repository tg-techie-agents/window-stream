// Pairing codes: a WebRTC session description packed into one line of text that a
// person can copy, paste, or read out. Pure logic, no DOM: node tests load it directly.
(function (root) {
  'use strict';
  const PACKED = 'WS1.';   // deflate-raw, then base64url
  const PLAIN = 'WS1u.';   // base64url only, for browsers without CompressionStream
  const MAX_SDP = 64 * 1024;

  const toB64u = bytes => {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };
  const fromB64u = text => {
    if (!/^[A-Za-z0-9_-]+$/.test(text)) throw new Error('The code contains characters that are not part of a pairing code.');
    const b64 = text.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  };

  async function pipe(bytes, stream) {
    const writer = stream.writable.getWriter();
    writer.write(bytes).catch(() => {});
    writer.close().catch(() => {});
    const reader = stream.readable.getReader();
    const chunks = [];
    let total = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > MAX_SDP * 2) { reader.cancel().catch(() => {}); throw new Error('The code expands to far more than a pairing code should.'); }
      chunks.push(value);
    }
    const out = new Uint8Array(total);
    let o = 0;
    for (const c of chunks) { out.set(c, o); o += c.length; }
    return out;
  }

  // TCP candidates (active, port 9) are placeholders no browser answers; dropping them
  // shortens the code and changes nothing about which paths can connect.
  function slim(sdp) {
    return sdp.split(/\r?\n/).filter(l => !/^a=candidate:\S+ \d+ tcp /i.test(l)).join('\r\n');
  }

  const canPack = () => typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';

  async function encode(type, sdp) {
    if (type !== 'offer' && type !== 'answer') throw new Error('type must be offer or answer');
    const bytes = new TextEncoder().encode(JSON.stringify({ v: 1, t: type, s: sdp }));
    if (canPack()) return PACKED + toB64u(await pipe(bytes, new CompressionStream('deflate-raw')));
    return PLAIN + toB64u(bytes);
  }

  // Returns the SDP string, or throws an Error whose message is fit to show the person.
  async function decode(text, expectedType) {
    const code = String(text || '').replace(/\s+/g, '');
    if (!code) throw new Error('Paste the code first.');
    let body, packed;
    if (code.startsWith(PACKED)) { packed = true; body = code.slice(PACKED.length); }
    else if (code.startsWith(PLAIN)) { packed = false; body = code.slice(PLAIN.length); }
    else throw new Error('That is not a pairing code (it should start with WS1.). Copy the whole code.');
    if (!/^[A-Za-z0-9_-]+$/.test(body)) throw new Error('The code contains characters that are not part of a pairing code.');
    let bytes;
    try {
      bytes = fromB64u(body);
      if (packed) {
        if (!canPack()) throw new Error('This browser cannot unpack that code (no DecompressionStream).');
        bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
      }
    } catch (e) {
      if (/cannot unpack|expands/.test(e.message)) throw e;
      throw new Error('The code is damaged or cut short. Copy it again, all of it.');
    }
    let msg;
    try { msg = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
    catch { throw new Error('The code is damaged or cut short. Copy it again, all of it.'); }
    if (!msg || msg.v !== 1) throw new Error('This code comes from a different version of the tool.');
    if (msg.t !== expectedType) {
      throw new Error(expectedType === 'offer'
        ? 'That is a reply code. Here you need the code from the sharing side.'
        : 'That is the sharing side\u2019s code. Here you need the reply code from the watching side.');
    }
    if (typeof msg.s !== 'string' || msg.s.length > MAX_SDP || !msg.s.startsWith('v=0')) throw new Error('The code does not hold a valid session description.');
    return msg.s;
  }

  const api = { encode, decode, slim, canPack, MAX_SDP };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.WSSignal = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
