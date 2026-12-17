import { encode, decode, slim } from './signal.ts';

const WAIT_ICE_MS = 5000;

// ---- shared helpers ----------------------------------------------------------
const $ = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const e = document.getElementById(id);
  if (!e) throw new Error('missing element #' + id);
  return e as T;
};
const msgOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

function setStatus(el: HTMLElement, text: string, kind?: 'ok' | 'bad'): void {
  el.textContent = text;
  el.className = 'status' + (kind ? ' ' + kind : '');
}
function steps(list: HTMLElement[], on: number): void {
  list.forEach((li, i) => li.classList.toggle('off', i > on));
}
async function copy(textarea: HTMLTextAreaElement, button: HTMLButtonElement): Promise<void> {
  textarea.focus();
  textarea.select();
  let ok = false;
  try { await navigator.clipboard.writeText(textarea.value); ok = true; }
  catch { try { ok = document.execCommand('copy'); } catch { /* fall through */ } }
  const old = button.textContent;
  button.textContent = ok ? 'Copied' : 'Press Ctrl+C / \u2318C';
  setTimeout(() => { button.textContent = old; }, 1800);
}

// Keep the codecs every current browser can decode (VP8, VP9, H.264) and their repair
// streams. Dropping AV1 and the forward-error-correction entries shortens the code.
function useCommonCodecs(t: RTCRtpTransceiver): void {
  if (!t.setCodecPreferences || !window.RTCRtpSender || !RTCRtpSender.getCapabilities) return;
  const caps = RTCRtpSender.getCapabilities('video');
  if (!caps) return;
  const keep = caps.codecs.filter(c => /^video\/(VP8|VP9|H264|rtx)$/i.test(c.mimeType));
  if (keep.length) { try { t.setCodecPreferences(keep); } catch { /* keep the browser default */ } }
}
function iceServers(): RTCIceServer[] {
  const v = $<HTMLInputElement>('stun').value.trim();
  if (!v) return [];
  if (!/^stuns?:[A-Za-z0-9.\-[\]:]+$/.test(v)) throw new Error('The STUN address should look like stun:host:3478.');
  return [{ urls: v }];
}
function gathered(pc: RTCPeerConnection): Promise<void> {
  return new Promise(resolve => {
    if (pc.iceGatheringState === 'complete') return resolve();
    const done = () => { clearTimeout(t); pc.removeEventListener('icegatheringstatechange', on); resolve(); };
    const on = () => { if (pc.iceGatheringState === 'complete') done(); };
    const t = setTimeout(done, WAIT_ICE_MS);
    pc.addEventListener('icegatheringstatechange', on);
  });
}
async function describePath(pc: RTCPeerConnection): Promise<string> {
  const stats = await pc.getStats();
  let pair: RTCStats & Record<string, unknown> | undefined;
  const cands = new Map<string, RTCStats & Record<string, unknown>>();
  stats.forEach((r: RTCStats & Record<string, unknown>) => {
    if (r.type === 'local-candidate' || r.type === 'remote-candidate') cands.set(r.id, r);
    if (r.type === 'transport' && typeof r.selectedCandidatePairId === 'string') pair = stats.get(r.selectedCandidatePairId);
  });
  if (!pair) stats.forEach((r: RTCStats & Record<string, unknown>) => {
    if (r.type === 'candidate-pair' && (r.selected || (r.nominated && r.state === 'succeeded'))) pair = r;
  });
  if (!pair) return '';
  const kinds = [cands.get(String(pair.localCandidateId)), cands.get(String(pair.remoteCandidateId))].map(c => c?.candidateType);
  if (kinds.includes('relay')) return 'relayed';
  return kinds.every(k => k === 'host') ? 'direct, same network' : 'direct';
}

// displaySurface is a hint some browsers honour; the picker stays the person's choice.
function captureWindow(): Promise<MediaStream> {
  return navigator.mediaDevices.getDisplayMedia({
    video: { displaySurface: 'window', frameRate: { ideal: 30, max: 60 } } as MediaTrackConstraints,
    audio: false,
  });
}
function describeCapture(track: MediaStreamTrack): string {
  const s = track.getSettings() as MediaTrackSettings & { displaySurface?: string };
  const kind = s.displaySurface === 'monitor' ? 'a whole screen' : s.displaySurface === 'browser' ? 'a browser tab'
    : s.displaySurface === 'window' ? 'a window' : 'your selection';
  return kind + (s.width ? ' (' + s.width + '\u00d7' + s.height + ')' : '');
}
function captureError(e: unknown): string {
  return e instanceof Error && e.name === 'NotAllowedError' ? 'No window was chosen.' : 'Could not capture: ' + msgOf(e);
}

// ---- role switch -------------------------------------------------------------
function show(role: 'share' | 'watch'): void {
  $('tab-share').setAttribute('aria-pressed', String(role === 'share'));
  $('tab-watch').setAttribute('aria-pressed', String(role === 'watch'));
  $('panel-share').hidden = role !== 'share';
  $('panel-watch').hidden = role !== 'watch';
}
$('tab-share').onclick = () => show('share');
$('tab-watch').onclick = () => show('watch');

// ---- view here (no network: the capture is shown in this tab) ---------------
const vwStatus = $('vw-status');
const vwVideo = $<HTMLVideoElement>('vw-video');
const vwStop = $<HTMLButtonElement>('vw-stop');
const vwFull = $<HTMLButtonElement>('vw-full');
let vwStream: MediaStream | null = null;

function vwReset(message = '', kind?: 'ok' | 'bad'): void {
  if (vwStream) { vwStream.getTracks().forEach(t => { t.onended = null; t.stop(); }); vwStream = null; }
  vwVideo.srcObject = null; vwVideo.hidden = true;
  vwStop.hidden = true; vwFull.hidden = true;
  setStatus(vwStatus, message, kind);
}
if (!navigator.mediaDevices?.getDisplayMedia) {
  $<HTMLButtonElement>('vw-pick').disabled = true;
  setStatus(vwStatus, 'This browser cannot capture a window (no getDisplayMedia).', 'bad');
}
$('vw-pick').onclick = async () => {
  vwReset();
  let stream: MediaStream;
  try { stream = await captureWindow(); }
  catch (e) { return setStatus(vwStatus, captureError(e), 'bad'); }
  vwStream = stream;
  const track = stream.getVideoTracks()[0]!;
  try { track.contentHint = 'detail'; } catch { /* optional */ }
  track.onended = () => vwReset('The window was closed or capture was stopped.');
  vwVideo.srcObject = stream; vwVideo.hidden = false;
  vwStop.hidden = false; vwFull.hidden = false;
  vwVideo.play().catch(() => {});
  setStatus(vwStatus, 'Showing ' + describeCapture(track) + '.', 'ok');
};
vwStop.onclick = () => vwReset('Stopped.');
vwFull.onclick = () => { void vwVideo.requestFullscreen?.(); };

// ---- share -------------------------------------------------------------------
const sh: { pc: RTCPeerConnection | null; stream: MediaStream | null } = { pc: null, stream: null };
const shSteps = [$('sh-1'), $('sh-2'), $('sh-3')];
const shStatus = $('sh-status');
const shPreview = $<HTMLVideoElement>('sh-preview');
const shOffer = $<HTMLTextAreaElement>('sh-offer');
const shAnswer = $<HTMLTextAreaElement>('sh-answer');
const shMake = $<HTMLButtonElement>('sh-make');
const shApply = $<HTMLButtonElement>('sh-apply');
const shStop = $<HTMLButtonElement>('sh-stop');

if (!navigator.mediaDevices?.getDisplayMedia) {
  $<HTMLButtonElement>('sh-pick').disabled = true;
  setStatus(shStatus, 'This browser cannot capture a window (no getDisplayMedia). You can still receive one.', 'bad');
}

function shReset(message = '', kind?: 'ok' | 'bad'): void {
  if (sh.pc) { sh.pc.close(); sh.pc = null; }
  if (sh.stream) { sh.stream.getTracks().forEach(t => { t.onended = null; t.stop(); }); sh.stream = null; }
  shPreview.srcObject = null; shPreview.hidden = true;
  shMake.disabled = true; shApply.disabled = true; shStop.hidden = true;
  shOffer.value = ''; shAnswer.value = '';
  steps(shSteps, 0);
  setStatus(shStatus, message, kind);
}

$('sh-pick').onclick = async () => {
  shReset();
  let stream: MediaStream;
  try { stream = await captureWindow(); }
  catch (e) { return setStatus(shStatus, captureError(e), 'bad'); }
  sh.stream = stream;
  const track = stream.getVideoTracks()[0]!;
  try { track.contentHint = 'detail'; } catch { /* optional */ }
  track.onended = () => shReset('The shared window was closed or sharing was stopped.');
  shPreview.srcObject = stream; shPreview.hidden = false;
  shStop.hidden = false; shMake.disabled = false;
  steps(shSteps, 1);
  setStatus(shStatus, 'Sharing ' + describeCapture(track) + '. Nobody sees it until you pair.', 'ok');
};

shMake.onclick = async () => {
  try {
    const pc = new RTCPeerConnection({ iceServers: iceServers() });
    sh.pc = pc;
    const track = sh.stream!.getVideoTracks()[0]!;
    useCommonCodecs(pc.addTransceiver(track, { direction: 'sendonly', streams: [sh.stream!] }));
    pc.onconnectionstatechange = () => { void shConn(pc); };
    await pc.setLocalDescription(await pc.createOffer());
    setStatus(shStatus, 'Gathering network addresses\u2026');
    await gathered(pc);
    shOffer.value = await encode('offer', slim(pc.localDescription!.sdp));
    shApply.disabled = false;
    steps(shSteps, 2);
    setStatus(shStatus, 'Send the code to the watching side, then paste its reply below.');
  } catch (e) { setStatus(shStatus, msgOf(e), 'bad'); }
};

shApply.onclick = async () => {
  try {
    const sdp = await decode(shAnswer.value, 'answer');
    await sh.pc!.setRemoteDescription({ type: 'answer', sdp });
    setStatus(shStatus, 'Connecting\u2026');
  } catch (e) { setStatus(shStatus, msgOf(e), 'bad'); }
};

async function shConn(pc: RTCPeerConnection): Promise<void> {
  if (pc !== sh.pc) return;
  if (pc.connectionState === 'connected') {
    setStatus(shStatus, 'Connected: the other side is watching (' + (await describePath(pc)) + ').', 'ok');
  } else if (pc.connectionState === 'failed') {
    setStatus(shStatus, 'The connection failed. The two machines could not reach each other directly; see \u201cNetwork options\u201d.', 'bad');
  } else if (pc.connectionState === 'disconnected') {
    setStatus(shStatus, 'The connection dropped. It may recover; if not, stop and pair again.');
  }
}
shStop.onclick = () => shReset('Stopped. Nothing is being shared.');
$('sh-copy').onclick = () => { void copy(shOffer, $<HTMLButtonElement>('sh-copy')); };

// ---- watch -------------------------------------------------------------------
const wa: { pc: RTCPeerConnection | null; timer: ReturnType<typeof setInterval> | undefined } = { pc: null, timer: undefined };
const waSteps = [$('wa-1'), $('wa-2')];
const waStatus = $('wa-status');
const waVideo = $<HTMLVideoElement>('wa-video');
const waOffer = $<HTMLTextAreaElement>('wa-offer');
const waReply = $<HTMLTextAreaElement>('wa-reply');
const waMake = $<HTMLButtonElement>('wa-make');

function waReset(message = '', kind?: 'ok' | 'bad'): void {
  clearInterval(wa.timer);
  if (wa.pc) { wa.pc.close(); wa.pc = null; }
  waVideo.srcObject = null; $('wa-stage').hidden = true;
  waReply.value = ''; waMake.disabled = false;
  steps(waSteps, 0);
  setStatus(waStatus, message, kind);
}

waMake.onclick = async () => {
  try {
    const sdp = await decode(waOffer.value, 'offer');
    waReset();
    const pc = new RTCPeerConnection({ iceServers: iceServers() });
    wa.pc = pc;
    pc.ontrack = e => {
      waVideo.srcObject = e.streams[0] ?? new MediaStream([e.track]);
      $('wa-stage').hidden = false;
      waVideo.play().catch(() => {});
    };
    pc.onconnectionstatechange = () => { void waConn(pc); };
    await pc.setRemoteDescription({ type: 'offer', sdp });
    await pc.setLocalDescription(await pc.createAnswer());
    setStatus(waStatus, 'Gathering network addresses\u2026');
    await gathered(pc);
    waReply.value = await encode('answer', slim(pc.localDescription!.sdp));
    waMake.disabled = true;
    steps(waSteps, 1);
    setStatus(waStatus, 'Send the reply code back to the sharing side.');
  } catch (e) { waReset(msgOf(e), 'bad'); }
};

async function waConn(pc: RTCPeerConnection): Promise<void> {
  if (pc !== wa.pc) return;
  if (pc.connectionState === 'connected') {
    clearInterval(wa.timer);
    const path = await describePath(pc);
    const tick = async () => {
      let line = 'Connected (' + path + ')';
      (await pc.getStats()).forEach((r: RTCStats & Record<string, unknown>) => {
        if (r.type === 'inbound-rtp' && r.kind === 'video' && r.frameWidth) {
          line += ' \u00b7 ' + r.frameWidth + '\u00d7' + r.frameHeight + (r.framesPerSecond ? ' @ ' + Math.round(Number(r.framesPerSecond)) + ' fps' : '');
        }
      });
      if (pc === wa.pc) setStatus(waStatus, line, 'ok');
    };
    void tick();
    wa.timer = setInterval(() => { void tick(); }, 1000);
  } else if (pc.connectionState === 'failed') {
    setStatus(waStatus, 'The connection failed. The two machines could not reach each other directly; see \u201cNetwork options\u201d.', 'bad');
  } else if (pc.connectionState === 'disconnected' || pc.connectionState === 'closed') {
    clearInterval(wa.timer);
    setStatus(waStatus, 'The sharing side disconnected.');
  }
}
$('wa-copy').onclick = () => { void copy(waReply, $<HTMLButtonElement>('wa-copy')); };
$('wa-stop').onclick = () => waReset('Stopped watching.');
$('wa-full').onclick = () => { void waVideo.requestFullscreen?.(); };

if (!window.RTCPeerConnection) {
  $<HTMLButtonElement>('sh-pick').disabled = true; waMake.disabled = true;
  setStatus(waStatus, 'This browser has no WebRTC, so it cannot send or receive a window.', 'bad');
}
steps(shSteps, 0); steps(waSteps, 0);
document.documentElement.setAttribute('data-ready', '1');
