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
  setStatus(status, 'This browser cannot capture a window (no getDisplayMedia).', 'bad');
}

$('vw-pick').onclick = async () => {
  reset();
  let s: MediaStream;
  try { s = await captureWindow(); }
  catch (e) { return setStatus(status, captureError(e), 'bad'); }
  const track = s.getVideoTracks()[0]!;
  // Some browsers say what was picked; if one says it is a whole screen, refuse it (a window was asked for).
  if ((track.getSettings() as MediaTrackSettings & { displaySurface?: string }).displaySurface === 'monitor') {
    s.getTracks().forEach(t => t.stop());
    return setStatus(status, 'That is a whole screen. Choose a single window instead.', 'bad');
  }
  stream = s;
  try { track.contentHint = 'detail'; } catch { /* optional */ }
  track.onended = () => reset('The window was closed or capture was stopped.');
  video.srcObject = s; video.hidden = false;
  stop.hidden = false; full.hidden = false;
  video.play().catch(() => {});
  setStatus(status, 'Showing ' + describeCapture(track) + '.', 'ok');
};
stop.onclick = () => reset('Stopped.');
full.onclick = () => { void video.requestFullscreen?.(); };
document.documentElement.setAttribute('data-ready', '1');
