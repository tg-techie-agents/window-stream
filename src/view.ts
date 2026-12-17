// View a window here: the capture is shown in this tab. No network, no WebRTC.
import { $, setStatus } from './dom.ts';
import { captureWindow, describeCapture, captureError } from './capture.ts';

const status = $('vw-status');
const video = $<HTMLVideoElement>('vw-video');
const stop = $<HTMLButtonElement>('vw-stop');
const full = $<HTMLButtonElement>('vw-full');
let stream: MediaStream | null = null;

function reset(message = '', kind?: 'ok' | 'bad'): void {
  if (stream) { stream.getTracks().forEach(t => { t.onended = null; t.stop(); }); stream = null; }
  video.srcObject = null; video.hidden = true;
  stop.hidden = true; full.hidden = true;
  setStatus(status, message, kind);
}

if (!navigator.mediaDevices?.getDisplayMedia) {
  $<HTMLButtonElement>('vw-pick').disabled = true;
  setStatus(status, 'This browser cannot capture a window or screen (no getDisplayMedia).', 'bad');
}

$('vw-pick').onclick = async () => {
  reset();
  let s: MediaStream;
  try { s = await captureWindow(); }
  catch (e) { return setStatus(status, captureError(e), 'bad'); }
  const track = s.getVideoTracks()[0]!;
  stream = s;
  try { track.contentHint = 'detail'; } catch { /* optional */ }
  track.onended = () => reset('Capture ended: the window was closed or sharing was stopped.');
  video.srcObject = s; video.hidden = false;
  stop.hidden = false; full.hidden = false;
  video.play().catch(() => {});
  setStatus(status, 'Showing ' + describeCapture(track) + '.', 'ok');
};
stop.onclick = () => reset('Stopped.');
full.onclick = () => { void video.requestFullscreen?.(); };
document.documentElement.setAttribute('data-ready', '1');
