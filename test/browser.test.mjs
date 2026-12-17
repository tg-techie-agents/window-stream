// Real Chrome, through the page's own UI: one click, the chosen window plays in the tab, Stop
// works. Chrome's fake media flags stand in for the window picker, so this checks the page's
// flow and that video plays, not that the picker lists real windows.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchChrome, attach, sleep } from './cdp.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
// WS_URL tests a hosted copy (for example the live Pages site) instead of the local file.
const url = (process.env.WS_URL || 'file://' + path.join(here, '..', 'dist') + '/') + 'index.html?t';
const chrome = await launchChrome({
  port: 9444,
  args: ['--window-size=1000,900', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
  urls: [url],
});
let failed = null;
try {
  const s = await attach(chrome, '?t');
  const click = id => s.send('Runtime.evaluate', { expression: `document.getElementById('${id}').click()`, userGesture: true });
  await s.waitFor("document.documentElement.dataset.ready === '1'", { label: 'page script started', timeoutMs: 15000 });
  if (!(await s.eval("!!document.getElementById('vw-pick') && document.querySelectorAll('button:not([hidden])').length === 1"))) throw new Error('the first screen is not exactly one button');
  console.log('first screen: one button');
  await click('vw-pick');
  await s.waitFor("document.getElementById('vw-video').videoWidth > 0 && !document.getElementById('vw-video').paused", { label: 'window shown in this tab', timeoutMs: 15000 });
  console.log('status:', await s.eval("document.getElementById('vw-status').textContent"));
  const q = "document.getElementById('vw-video').getVideoPlaybackQuality().totalVideoFrames";
  const a = await s.eval(q); await sleep(1200); const b = await s.eval(q);
  if (!(b > a)) throw new Error(`frames not advancing (${a} -> ${b})`);
  console.log('frames advancing:', a, '->', b);
  await click('vw-stop');
  if (!(await s.eval("document.getElementById('vw-video').hidden"))) throw new Error('Stop did not hide the video');
  console.log('Stop works');
  // A browser that reports a whole-screen pick (Chrome and Edge do) must still play it: the operator allows whole screens.
  await s.eval(`(() => { const g = navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getDisplayMedia = async c => { const m = await g(c); const t = m.getVideoTracks()[0]; const gs = t.getSettings.bind(t);
      t.getSettings = () => ({ ...gs(), displaySurface: 'monitor' }); return m; }; })()`);
  await click('vw-pick');
  await s.waitFor("document.getElementById('vw-video').videoWidth > 0 && !document.getElementById('vw-video').paused", { label: 'whole screen shown in this tab', timeoutMs: 15000 });
  const st = await s.eval("document.getElementById('vw-status').textContent");
  if (!/whole screen/.test(st)) throw new Error('whole-screen pick not shown: ' + st);
  console.log('whole screen allowed:', st);
  await click('vw-stop');
  console.log('PASS');
} catch (e) { failed = e; console.log('FAIL:', e.message); }
finally { await chrome.close(); }
process.exit(failed ? 1 : 0);
