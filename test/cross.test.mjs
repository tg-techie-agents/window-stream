// One sharer and one watcher in different browsers, paired through the page's own UI.
//   node test/cross.test.mjs chrome-share firefox-watch
//   node test/cross.test.mjs firefox-share chrome-watch
// Chrome runs on this Mac with fake capture; Firefox is the Ubuntu 22.04 test machine
// (see AGENTS.md), started by test/ff-start.sh with remote debugging on port 9222,
// with dist/window-stream.html pushed into that machine's home folder.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { launchChrome, attach, sleep } from './cdp.mjs';
import { connectFirefox } from './bidi.mjs';

const [shareKind, watchKind] = process.argv.slice(2).map(a => a.split('-')[0]);
const FF_URL = process.env.WS_FIREFOX_URL;
if (!FF_URL) { console.error('set WS_FIREFOX_URL to the file URL of dist/window-stream.html on the Firefox machine'); process.exit(2); }
const here = path.dirname(fileURLToPath(import.meta.url));
const CHROME_URL = 'file://' + path.join(here, '..', 'dist', 'window-stream.html');

// Drives Firefox's native capture popup on the Ubuntu machine's Xvfb display with xdotool:
// open the "Select window or screen" list, take its first entry (the window), press Allow.
// Coordinates are relative to the popup's own geometry, measured on Firefox 162.0.1.
const ORB = ['-m', process.env.WS_ORB_MACHINE || 'window-stream-test'];
const xsh = c => execFileSync('orb', [...ORB, 'bash', '-c', 'export DISPLAY=:99; ' + c], { encoding: 'utf8', timeout: 20000 }).trim();
const popups = () => xsh(`for w in $(xdotool search --onlyvisible --name '^Firefox$'); do echo "$w $(xdotool getwindowgeometry --shell $w | tr '\\n' ' ')"; done`)
  .split('\n').filter(Boolean).map(l => Object.fromEntries([...l.matchAll(/(\w+)=(\d+)/g)].map(m => [m[1], +m[2]])));
async function pickFirefoxWindow() {
  await sleep(2500);
  let [panel] = popups();
  if (!panel) throw new Error('Firefox capture popup did not appear');
  xsh(`xdotool mousemove ${panel.X + 200} ${panel.Y + 63} click 1`); await sleep(1000);
  const list = popups().find(p => p.WINDOW !== panel.WINDOW);
  if (!list) throw new Error('window list did not open');
  xsh(`xdotool mousemove ${list.X + 190} ${list.Y + 47} click 1`); await sleep(1200);
  panel = popups().find(p => p.WINDOW === panel.WINDOW);
  xsh(`xdotool mousemove ${panel.X + 365} ${panel.Y + panel.HEIGHT - 32} click 1`);
}

let chrome = null, chromeSessions = [];
async function open(kind, tag) {
  if (kind === 'firefox') {
    const f = await connectFirefox(+(process.env.WS_FF_PORT || 9222));
    await f.goto(FF_URL);
    return f;
  }
  if (!chrome) chrome = await launchChrome({ port: 9446, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'], urls: [CHROME_URL + '?' + tag] });
  else await fetch(`http://127.0.0.1:9446/json/new?${CHROME_URL}?${tag}`, { method: 'PUT' });
  const s = await attach(chrome, '?' + tag);
  chromeSessions.push(s);
  return s;
}
const q = (s, expr) => s.eval(expr);
const click = (s, id) => s.eval(`document.getElementById('${id}').click()`);
const val = (s, id) => s.eval(`document.getElementById('${id}').value`);
const txt = (s, id) => s.eval(`document.getElementById('${id}').textContent`);

let failed = null, A = null, B = null;
try {
  A = await open(shareKind, 'a');
  B = await open(watchKind, 'b');
  for (const [n, s] of [['share', A], ['watch', B]]) await s.waitFor("document.documentElement.dataset.ready === '1'", { label: n + ' page ready', timeoutMs: 20000 });
  console.log('ua share:', await q(A, 'navigator.userAgent'));
  console.log('ua watch:', await q(B, 'navigator.userAgent'));
  await click(B, 'tab-watch');
  await click(A, 'sh-pick');
  if (shareKind === 'firefox' && process.env.WS_PICK === 'window') await pickFirefoxWindow();
  await A.waitFor("document.getElementById('sh-make').disabled === false", { label: 'window chosen (picker)', timeoutMs: 20000 });
  console.log('share status:', await txt(A, 'sh-status'));
  if (process.env.WS_PICK === 'window') {
    const [sw, sh_] = (await q(A, '[screen.width, screen.height]'));
    const m = (await txt(A, 'sh-status')).match(/(\d+)\u00d7(\d+)/);
    if (m && +m[1] === sw && +m[2] === sh_) throw new Error('shared size equals the whole screen: a window was not picked');
    console.log('shared size differs from the screen size', sw + 'x' + sh_, '=> a single window');
  }
  await click(A, 'sh-make');
  await A.waitFor("document.getElementById('sh-offer').value.startsWith('WS1.')", { label: 'offer code' });
  const offer = await val(A, 'sh-offer');
  console.log('offer length:', offer.length);
  await B.eval(`document.getElementById('wa-offer').value = ${JSON.stringify(offer)}`);
  await click(B, 'wa-make');
  await B.waitFor("document.getElementById('wa-reply').value.startsWith('WS1.')", { label: 'reply code' });
  const reply = await val(B, 'wa-reply');
  console.log('reply length:', reply.length);
  await A.eval(`document.getElementById('sh-answer').value = ${JSON.stringify(reply)}`);
  await click(A, 'sh-apply');
  await B.waitFor("/Connected/.test(document.getElementById('wa-status').textContent) && /\\d+\u00d7\\d+/.test(document.getElementById('wa-status').textContent)", { label: 'watcher connected with video size', timeoutMs: 40000 });
  console.log('watch status:', await txt(B, 'wa-status'));
  await B.waitFor("document.getElementById('wa-video').videoWidth > 0", { label: 'video has size' });
  // getVideoPlaybackQuality is not reliable for streams in Firefox; compare what is drawn.
  const sig = `(()=>{const v=document.getElementById('wa-video');const c=document.createElement('canvas');c.width=64;c.height=36;const x=c.getContext('2d');x.drawImage(v,0,0,64,36);const d=x.getImageData(0,0,64,36).data;let h=0;for(let i=0;i<d.length;i++)h=(h*31+d[i])|0;return h+':'+v.currentTime.toFixed(2)})()`;
  const seen = new Set();
  for (let i = 0; i < 6; i++) { seen.add(await q(B, sig)); await sleep(400); }
  const hashes = new Set([...seen].map(x => x.split(':')[0]));
  if (hashes.size < 2) throw new Error('picture is not changing: ' + [...seen].join(' '));
  console.log('picture changing:', hashes.size, 'distinct frames in 6 samples');
  if (process.env.WS_SNAPSHOT) {
    const png = await q(B, `(()=>{const v=document.getElementById('wa-video');const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;c.getContext('2d').drawImage(v,0,0);return c.toDataURL('image/png')})()`);
    fs.writeFileSync(process.env.WS_SNAPSHOT, Buffer.from(png.split(',')[1], 'base64'));
    console.log('watcher frame saved to', process.env.WS_SNAPSHOT);
  }
  console.log('share status now:', await txt(A, 'sh-status'));
  console.log('PASS', shareKind + '-share', watchKind + '-watch');
} catch (e) { failed = e; console.log('FAIL:', e.message); }
finally {
  for (const s of [A, B]) { try { await Promise.race([s && s.close && s.close(), sleep(3000)]); } catch { /* ignore */ } }
  if (chrome) await chrome.close();
}
process.exit(failed ? 1 : 0);
