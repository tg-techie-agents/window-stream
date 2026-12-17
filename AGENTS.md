# Window Stream

Two self-contained HTML pages. `index.html`: pick a window, see it live in this tab (one click,
no network, no WebRTC in the file). `pair.html`: send it to a tab on another machine over WebRTC,
paired with copied text codes; no server. The operator asked for the simple case first and
called hiding the complex one under a disclosure "smooshing" (2026-12-17): keep them separate. If
`AGENTS.local.md` exists, read it too (this machine's context, never committed).

## Goals, in order

1. **The first screen is one button.** Anything that is not needed to view a window here
   stays out of the way.
2. **The viewer sees the window the sharer chose, and only it.** Picking happens in the
   browser's own picker; the page never sees other windows and never adds to what is sent.
3. **Works where claimed.** Target: current Chrome, Edge, Safari, Firefox, and Firefox on
   Ubuntu 22.04. A browser and platform is "supported" only after a run there, with version and
   date, recorded under State below; otherwise it is "untested".
4. **Zero egress by default.** CSP is `default-src 'none'` (plus `media-src blob:`); no page
   code makes a request. WebRTC between the peers is the only traffic. A STUN server is opt-in,
   typed by the person, and the page says it reveals their public address.
5. **Single file that opens from disk.** No server, install, or network to load it.
6. **Public and clean.** Nothing personal or machine-specific reaches the repo or the site.

Live: https://tg-techie-agents.github.io/window-stream/ (Pages, deployed by `.github/workflows/pages.yml`
from the committed `dist/`). Source: https://github.com/tg-techie-agents/window-stream

## Layout

- A standard Vite + TypeScript project: `index.html` + `src/view-main.ts`/`view.ts` (view here),
  `pair.html` + `pair-main.ts`/`pair.ts` (WebRTC UI), shared `dom.ts`, `capture.ts`, `signal.ts`
  (pairing codes, pure; tests import it directly, Node strips the types), `style.css`.
  `npm run build` typechecks and writes `dist/index.html` and `dist/pair.html`, each one static
  file with everything inlined (vite-plugin-singlefile, relative base, no preload polyfill). `dist/` is a
  committed build output: change `src/`, build, commit both.
- `scripts/scan.mjs` the public-data and security scan; `scan-allow.json` its reviewed
  exceptions; `prepush.mjs` the gate; `hooks/` the git hooks.
- `test/` unit, browser, cross-browser, static, and scanner tests.

## Commands

- `npm run setup` once per clone (points git at `scripts/hooks`).
- `npm test` typecheck, pairing-code unit tests, build, shipped-page invariants, scanner
  self-test. `npm run test:browser` two real Chrome tabs through the page's own UI, with
  Chrome's fake capture source (pairing and video flow, not the picker), plus the file served
  from a nested path over http. `npm run scan` strict scan, `npm run prepush` the whole gate
  (clean `npm ci`, build, drift check, tests, `npm audit`).
- `node test/cross.test.mjs <share>-<browser> <watch>-<browser>` (e.g. `chrome-share
  firefox-watch`; `WS_URL` on `test:browser` tests a hosted copy) pairs Chrome on this machine with Firefox on a Linux machine reached by
  `orb` (OrbStack), started by `test/ff-start.sh` (Firefox WebDriver BiDi on port 9222).
  Env: `WS_FIREFOX_URL` (file URL of the page on that machine), `WS_ORB_MACHINE`,
  `WS_PICK=window` (drive Firefox's real picker with xdotool; coordinates were measured on
  Firefox 162.0.1 and may need re-measuring), `WS_SNAPSHOT=<png>` (save the watcher's frame).
  Snap Firefox keeps its profile under `$HOME`. `AUTOGRANT=1` for `ff-start.sh` skips the
  prompt and shares the whole screen, so that run does not test window picking.

## Publishing is gated, mechanically

`pre-commit` scans what is staged, `commit-msg` the message, `pre-push` runs
`scripts/prepush.mjs` (strict scan of tree and history, clean install and build equal committed `dist/`,
static invariants, unit and scanner tests, `npm audit`). Do not bypass a hook; do not widen `scan-allow.json`
without reading what the new entry points at. Machine-specific names live in
`.scan-denylist.local` (gitignored); the strict scan refuses to run without it. When a scan
misses something, add its shape to `test/scan.test.mjs`.

## Conventions

- Commits are authored as the repository's public noreply identity, no harness or session
  trailers (the scanner rejects them). Run `git status` before staging; stage paths explicitly.
- Anything from the wire (a pairing code, an error) goes into the page as text
  (`textContent`), never as markup. A raw-HTML sink in `src/` fails the scan.
- Claims in the README come from a recorded run; say "measured once" when it was.
- No licence has been chosen for this project's code. Do not add one; it is the owner's call.

## State (2026-12-17)

Passing: Chrome 159 (macOS) to Chrome; Chrome 159 (macOS) sharing to Firefox 162.0.1 on
Ubuntu 22.04.5 (X11) watching; Firefox 162.0.1 on that Ubuntu picking one window in its real
picker (1280x781 against a 1280x800 screen) with Chrome watching at 30 fps, frame inspected;
Chrome 159 sharing to headless Firefox 162.0.1 on macOS watching (`WS_FF_PORT` picks the BiDi port);
the Ubuntu pairs re-run on the Vite/TypeScript build; dist served from a nested path over http;
the live site (byte-identical to dist/) loads and pairs in Chrome 159 and with headless Firefox 162.0.1 on macOS.
View-here (one click, shown in this tab) passes in Chrome 159 with the fake capture source; in Firefox
it uses the same getDisplayMedia call verified on Ubuntu, but view-here itself has not run in Firefox.
Untested: Wayland on Ubuntu 22.04, Safari, Edge, Firefox sharing on macOS (needs Screen Recording
permission), Windows, two physical
machines or networks, Firefox sharing to Firefox.
