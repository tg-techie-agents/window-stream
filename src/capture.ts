import { msgOf } from './dom.ts';

// displaySurface is a hint some browsers honour; the picker stays the person's choice.
export function captureWindow(): Promise<MediaStream> {
  return navigator.mediaDevices.getDisplayMedia({
    video: { displaySurface: 'window', frameRate: { ideal: 30, max: 60 } } as MediaTrackConstraints,
    audio: false,
  });
}
export function describeCapture(track: MediaStreamTrack): string {
  const s = track.getSettings() as MediaTrackSettings & { displaySurface?: string };
  const kind = s.displaySurface === 'monitor' ? 'a whole screen' : s.displaySurface === 'browser' ? 'a browser tab'
    : s.displaySurface === 'window' ? 'a window' : 'your selection';
  return kind + (s.width ? ' (' + s.width + '\u00d7' + s.height + ')' : '');
}
export function captureError(e: unknown): string {
  return e instanceof Error && e.name === 'NotAllowedError' ? 'No window was chosen.' : 'Could not capture: ' + msgOf(e);
}
