# Window Stream

Pick a window and watch it live in a browser tab. One HTML file, no install, no server. To
show the window in a tab on another machine, the video goes straight from browser to browser
over WebRTC, paired by copying a short text code each way.

Live: https://tg-techie-agents.github.io/window-stream/ (view a window here) and
https://tg-techie-agents.github.io/window-stream/pair.html (send a window to another machine).

Or open `dist/index.html` (or `dist/pair.html`) in a browser, from disk or from any static web host, at any path.

## Use

**View a window here** (`index.html`): press "Choose a window", pick one in your browser's own
picker, and it appears in the tab. Nothing is sent anywhere. This page has no WebRTC or pairing
code in it at all.

**Show a window on another machine** (`pair.html`, linked from the first page):

*Sending side*

1. "Send a window", then "Choose a window". Only what you pick is sent.
2. "Make code", and send the code to the receiving side (message, chat, anything).
3. Paste the reply code it sends back and press "Connect".

*Receiving side*

1. "Receive a window", paste the sending side's code, press "Make reply code".
2. Send the reply code back. The window appears once the sending side connects.

The page shows how the two sides are connected (same network, direct, relayed) and the video
size and frame rate.

## What it does and does not do

- **No server of any kind.** The page's Content-Security-Policy is `default-src 'none'`, so the
  browser itself refuses any request the page might make. The only traffic is the WebRTC
  stream between the two browsers.
- **Same network or VPN needs nothing else.** Across the internet, the two sides usually need
  a STUN server to find each other. It is off by default; "Network options" lets you type one
  on both sides, and doing so reveals your public address to that server.
- **No relay (TURN).** If both sides are behind strict NATs or firewalls that block direct
  connections, pairing fails; the page is written to report a failed connection (that path
  has not been exercised yet). Adding a relay would mean a server, which
  this project does not have.
- **A code contains the machine's network addresses.** Give it only to the person you pair with.
  It holds no password: anyone who gets the sharer's code can answer it and watch, so do not
  post it.
- **Video only.** No audio, no remote control, no clipboard. One viewer per code.
- Sharing needs a browser that offers screen capture (`getDisplayMedia`); without it the page
  disables sharing and says why. Watching needs only WebRTC.

## Browsers

Only what has been run is listed (2026-12-17; the Chrome pairs were also run against the live site, and Firefox on macOS watching from it); everything else is untested, not unsupported.

| Share | Watch | Result |
|---|---|---|
| Chrome 159, macOS | Chrome 159, macOS | works (two tabs, Chrome's fake capture source) |
| Chrome 159, macOS | Firefox 162.0.1, Ubuntu 22.04.5 (X11, snap) | works |
| Chrome 159, macOS | Firefox 162.0.1, macOS (headless) | works |
| Firefox 162.0.1, Ubuntu 22.04.5 (X11, snap), one window chosen in Firefox's picker | Chrome 159, macOS | works: 1280x781 at 30 fps, only that window's content arrived |

Not yet tested: Wayland sessions (the default on Ubuntu 22.04 desktops), Safari, Edge,
Windows, Firefox sharing on macOS, and two physical machines or networks. The Ubuntu machine above was a
virtual machine on the same host as the Chrome side.

## How it works

The sharer calls `getDisplayMedia` and builds a WebRTC offer. The offer is waited on until the
browser has gathered its addresses (so no trickle exchange is needed), packed (deflate, then
base64url) into a single line prefixed `WS1.`, and shown as the code. The watcher turns it into
an answer and returns it the same way. Codes measured 1,470 to 2,040 characters. Offers advertise only VP8,
VP9, and H.264, since every current browser decodes those.

## Development

A standard TypeScript web project: Vite and `tsc` (dev dependencies only, nothing ships but your
own code), Node 24 or later (developed on 26; the tests import `.ts` directly).

- `npm install`, then `npm run build` typechecks and writes `dist/index.html` and `dist/pair.html`:
  each one static file with the script and style inlined and a relative base, so it also opens from disk. `npm run dev`
  serves it with reload. `dist/` is committed so a Pages site can serve it as is.
- `npm test`: typecheck, pairing-code tests, shipped-page invariants (CSP, no network reference,
  no raw-HTML sinks, no `fetch`), and the public-data scanner's self-test.
- `npm run test:browser`: two Chrome tabs pair through the page's own UI (Chrome's fake capture
  source, so it checks pairing and video flow, not the picker), and the file is served from a
  nested path over http to check that the browser asks the server for nothing else.
- `node test/cross.test.mjs chrome-share firefox-watch` (or `firefox-share chrome-watch`): runs
  Chrome here against Firefox on a Linux machine; see `AGENTS.md` for the setup and variables.
- `npm run setup` once per clone installs the git hooks; `npm run prepush` is the whole gate.

No licence has been chosen yet.
