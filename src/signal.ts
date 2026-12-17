// Pairing codes: a WebRTC session description packed into one line of text that a
// person can copy, paste, or read out. Pure logic, no DOM: node tests import it directly.

const PACKED = 'WS1.'; // deflate-raw, then base64url
const PLAIN = 'WS1u.'; // base64url only, for browsers without CompressionStream
export const MAX_SDP = 64 * 1024;

export type CodeType = 'offer' | 'answer';

const toB64u = (bytes: Uint8Array): string => {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const fromB64u = (text: string): Uint8Array => {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const writer = stream.writable.getWriter();
  writer.write(bytes as BufferSource).catch(() => {});
  writer.close().catch(() => {});
  const reader = stream.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX_SDP * 2) {
      reader.cancel().catch(() => {});
      throw new Error('The code expands to far more than a pairing code should.');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

export const canPack = (): boolean => typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';

// TCP candidates (active, port 9) are placeholders no browser answers; dropping them
// shortens the code and changes nothing about which paths can connect.
export function slim(sdp: string): string {
  return sdp.split(/\r?\n/).filter(l => !/^a=candidate:\S+ \d+ tcp /i.test(l)).join('\r\n');
}

export async function encode(type: CodeType, sdp: string): Promise<string> {
  if (type !== 'offer' && type !== 'answer') throw new Error('type must be offer or answer');
  const bytes = new TextEncoder().encode(JSON.stringify({ v: 1, t: type, s: sdp }));
  if (canPack()) return PACKED + toB64u(await pipe(bytes, new CompressionStream('deflate-raw')));
  return PLAIN + toB64u(bytes);
}

// Returns the SDP string, or throws an Error whose message is fit to show the person.
export async function decode(text: string, expectedType: CodeType): Promise<string> {
  const code = String(text || '').replace(/\s+/g, '');
  if (!code) throw new Error('Paste the code first.');
  let body: string;
  let packed: boolean;
  if (code.startsWith(PACKED)) { packed = true; body = code.slice(PACKED.length); }
  else if (code.startsWith(PLAIN)) { packed = false; body = code.slice(PLAIN.length); }
  else throw new Error('That is not a pairing code (it should start with WS1.). Copy the whole code.');
  if (!/^[A-Za-z0-9_-]+$/.test(body)) throw new Error('The code contains characters that are not part of a pairing code.');
  let bytes: Uint8Array;
  try {
    bytes = fromB64u(body);
    if (packed) {
      if (!canPack()) throw new Error('This browser cannot unpack that code (no DecompressionStream).');
      bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
    }
  } catch (e) {
    const m = e instanceof Error ? e.message : '';
    if (/cannot unpack|expands/.test(m)) throw e;
    throw new Error('The code is damaged or cut short. Copy it again, all of it.');
  }
  let msg: { v?: number; t?: string; s?: unknown } | null;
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
