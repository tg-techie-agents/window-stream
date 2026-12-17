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
  if (!(await s.eval("!!document.getElementById('vw-pick') && document.querySelectorAll('main button:not([hidden])').length === 1 && document.querySelectorAll('button:not([hidden])').length === 2 && !!document.querySelector('footer #save')"))) throw new Error('the first screen is not one button plus the discreet Save in the footer');
  console.log('first screen: one button, Save in the footer');
  const ver = await s.eval("document.querySelector('meta[name=version]').content");
  if (!(/^\d+\.\d+\.\d+$/.test(ver) && (await s.eval('document.querySelector("footer").textContent')).includes('v' + ver))) throw new Error('version missing or not shown: ' + ver);
  console.log('version shown:', ver);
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
  // Save this page: after all the above, the saved file is still the page as it loaded.
  await s.eval(`(() => { const c = URL.createObjectURL.bind(URL); window.__saved = null; URL.createObjectURL = b => { window.__saved = b.text(); return c(b); }; })()`);
  await click('save');
  const saved = await s.eval('window.__saved');
  if (!/^<!DOCTYPE html>/.test(saved) || !saved.includes("default-src 'none'") || !saved.includes('type="module"')) throw new Error('saved file is not the page');
  // (the script text itself contains words like "Showing", so check the markup: empty status, no ready flag)
  if (/<html[^>]*data-ready/.test(saved) || !/id="vw-status"[^>]*><\/div>/.test(saved) || !/<video[^>]*\shidden/.test(saved)) throw new Error('saved file carries page state');
  console.log('Save this page: pristine file,', saved.length, 'bytes');
  console.log('PASS');
} catch (e) { failed = e; console.log('FAIL:', e.message); }
finally { await chrome.close(); }
process.exit(failed ? 1 : 0);
