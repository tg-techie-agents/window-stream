// Two real Chrome tabs, one shares and one watches, paired through the page's own UI.
// Chrome's fake media flags stand in for the window picker; this checks the mechanism
// (pairing, WebRTC, video arriving), not that the picker lists real windows.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchChrome, attach, sleep } from './cdp.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
// WS_URL tests a hosted copy (for example the live Pages site) instead of the local file.
const base = process.env.WS_URL || 'file://' + path.join(here, '..', 'dist') + '/';
const url = base + 'pair.html';
const viewUrl = base + 'index.html';
const chrome = await launchChrome({
  port: 9444,
  args: ['--window-size=1000,900', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
  urls: [url + '?role=share', url + '?role=watch', viewUrl + '?role=view'],
});
let failed = null;
try {
  const A = await attach(chrome, 'role=share');
  const B = await attach(chrome, 'role=watch');
  const C = await attach(chrome, 'role=view');
  const click = async (s, id) => s.send('Runtime.evaluate', { expression: `document.getElementById('${id}').click()`, userGesture: true });
  await A.waitFor("document.documentElement.dataset.ready === '1'", { label: 'share page script started', timeoutMs: 15000 });
  await B.waitFor("document.documentElement.dataset.ready === '1'", { label: 'watch page script started', timeoutMs: 15000 });
  // View here: one click on the page's default tab, the chosen window shows in this tab, no pairing.
  await C.waitFor("document.documentElement.dataset.ready === '1'", { label: 'view page script started', timeoutMs: 15000 });
  if (!(await C.eval("document.getElementById('panel-view').offsetParent !== null && !document.getElementById('tab-share') && !document.getElementById('sh-pick')"))) throw new Error('the view page is not just the one view panel');
  await click(C, 'vw-pick');
  await C.waitFor("document.getElementById('vw-video').videoWidth > 0 && !document.getElementById('vw-video').paused", { label: 'window shown in this tab', timeoutMs: 15000 });
  console.log('view here:', await C.eval("document.getElementById('vw-status').textContent"));
  const v1 = await C.eval("document.getElementById('vw-video').getVideoPlaybackQuality().totalVideoFrames");
  await sleep(1200);
  const v2 = await C.eval("document.getElementById('vw-video').getVideoPlaybackQuality().totalVideoFrames");
  if (!(v2 > v1)) throw new Error(`view-here frames not advancing (${v1} -> ${v2})`);
  await click(C, 'vw-stop');
  if (!(await C.eval("document.getElementById('vw-video').hidden"))) throw new Error('stop did not hide the video');
  console.log('view here frames advancing:', v1, '->', v2, 'and stop works');
  console.log('secure context:', await A.eval('window.isSecureContext'));

  await click(B, 'tab-watch');
  await click(A, 'sh-pick');
  await A.waitFor("document.getElementById('sh-make').disabled === false", { label: 'window chosen', timeoutMs: 15000 });
  console.log('share status:', await A.eval("document.getElementById('sh-status').textContent"));
  await click(A, 'sh-make');
  await A.waitFor("document.getElementById('sh-offer').value.startsWith('WS1.')", { label: 'offer code' });
  const offer = await A.eval("document.getElementById('sh-offer').value");
  console.log('offer code length:', offer.length);

  await B.eval(`document.getElementById('wa-offer').value = ${JSON.stringify(offer)}`);
  await click(B, 'wa-make');
  await B.waitFor("document.getElementById('wa-reply').value.startsWith('WS1.')", { label: 'reply code' });
  const reply = await B.eval("document.getElementById('wa-reply').value");
  await A.eval(`document.getElementById('sh-answer').value = ${JSON.stringify(reply)}`);
  await click(A, 'sh-apply');

  await B.waitFor("/Connected/.test(document.getElementById('wa-status').textContent) && /\\d+\u00d7\\d+/.test(document.getElementById('wa-status').textContent)", { label: 'watcher connected with video size', timeoutMs: 30000 });
  console.log('watch status:', await B.eval("document.getElementById('wa-status').textContent"));
  await B.waitFor("document.getElementById('wa-video').videoWidth > 0 && !document.getElementById('wa-video').paused", { label: 'video playing' });
  const t1 = await B.eval("document.getElementById('wa-video').getVideoPlaybackQuality().totalVideoFrames");
  await sleep(1500);
  const t2 = await B.eval("document.getElementById('wa-video').getVideoPlaybackQuality().totalVideoFrames");
  if (!(t2 > t1)) throw new Error(`video frames not advancing (${t1} -> ${t2})`);
  console.log(`frames advancing: ${t1} -> ${t2}`);
  console.log('share status now:', await A.eval("document.getElementById('sh-status').textContent"));

  // Wrong-direction paste is refused with a readable message, and nothing connects.
  await click(B, 'wa-stop');
  await B.eval(`document.getElementById('wa-offer').value = ${JSON.stringify(reply)}`);
  await click(B, 'wa-make');
  const msg = await B.eval("document.getElementById('wa-status').textContent");
  if (!/sharing side/.test(msg)) throw new Error('wrong-direction message missing: ' + msg);
  console.log('wrong-direction paste refused:', msg);
  console.log('PASS');
} catch (e) { failed = e; console.log('FAIL:', e.message); }
finally { await chrome.close(); }
process.exit(failed ? 1 : 0);
