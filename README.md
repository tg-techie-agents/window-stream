# Window Stream

Pick a window and watch it live in a browser tab. One small HTML file. After it has loaded, the
page makes no network requests at all: its Content-Security-Policy is `default-src 'none'`, so the
browser itself refuses any. Save the file and it works offline.

Live: https://tg-techie-agents.github.io/window-stream/ , or open `dist/index.html` from disk.

## Use

Press "Choose a window". Your browser shows its own picker; the window you pick plays in the tab.
"Stop" ends it, "Full screen" fills the screen. The page never sees your other windows.

Browsers that report what was picked (Chrome and Edge) have a whole-screen pick refused with a
message. Firefox does not report it, so there the picker is the only guard: choose a window.

## Browsers

Only what has been run is listed (2026-12-17); everything else is untested, not unsupported.

| Browser | Result |
|---|---|
| Chrome 159, macOS | the page shows the chosen window (Chrome's fake capture source) |
| Firefox 162.0.1, Ubuntu 22.04.5 (X11, snap) | capturing a single window through Firefox's real picker worked (1280x781) on an earlier build of this page that shared the capture over WebRTC; the current page uses the same capture call but has not run there |
| Firefox 162.0.1, macOS | capturing through macOS's window picker worked on that earlier build; the current page has not run there |

Not tested: Safari, Edge, Windows, Wayland sessions (Ubuntu 22.04's default desktop).

## Development

A standard TypeScript web project: Vite and `tsc` (dev dependencies only; nothing ships but the
code in `src/`). Node 24 or later (developed on 26).

- `npm install`, then `npm run build` typechecks and writes `dist/index.html`, one static file with
  script and style inlined and a relative base, so it opens from disk and hosts at any path.
  `dist/` is committed; a workflow publishes it to Pages.
- `npm test`: typecheck, build, shipped-page invariants (CSP, no network reference, no `fetch`, no
  WebRTC, no raw-HTML sinks), and the public-data scanner's self-test.
- `npm run test:browser`: Chrome through the page's own UI (fake capture source), and the file
  served from a nested path over http with a check that the server is asked for nothing but the
  document. `WS_URL=<base url> node test/browser.test.mjs` tests a hosted copy.
- `npm run setup` once per clone installs the git hooks; `npm run prepush` is the whole gate.

Two-machine streaming over WebRTC with copied pairing codes existed on this site until 2026-12-17 and
was removed as more than was wanted; it is kept in git at the tag `pairing-v1`.

No licence has been chosen yet.
