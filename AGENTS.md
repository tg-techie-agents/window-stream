# TLB (Tab Lookaside (video) Buffer)

One small self-contained HTML page: pick a window, see it live in this tab. After it loads it makes
no network request (CSP `default-src 'none'`), so it works saved and offline. If `AGENTS.local.md`
exists, read it too (this machine's context, never committed).

The operator asked for exactly this (2026-12-17) and rejected everything more: a two-machine
pairing tool I built first (kept at git tag `pairing-v1`), then hiding it under a disclosure
("it didn't make it simpler it just smooshed the complexity"). Do not add features to the first
screen; one button is the product. Adding network code needs his words.

## Goals, in order

1. **One button, one window.** The first screen is a single "Choose a window" button; the chosen
   window plays in the tab. Anything that is not that stays out of the file, not just out of sight.
   The footer carries the version and a subtle ↓ button that saves the page (not a text link: operator,
   2026-12-17 19:28: "Discrete download button meant subtle ... no call to attention but a ↓ button ...
   not ... link"), because the operator asked
   (2026-12-17: "maybe have a discrete save button" and "missing basic artifact/website things like
   version number , etc"). The page's copy is his wording; do not rewrite it. He renamed it from
   "window stream" to "Tab Lookaside (video) Buffer" or "TLB" ("for funny/short", 2026-12-17 19:28);
   the page shows TLB with the full name as its title and tooltip. The repo and Pages path keep
   `window-stream` until he says to rename them (that changes the public URL).
2. **Specific windows work; whole screens are allowed too.** Picking happens in the browser's own
   picker; the page never sees other windows and refuses nothing the person picks (operator,
   2026-12-17 18:37: "It's fine if it supports whole screens too .. it just has to support specific
   windows that's the whole use case"). Earlier I refused whole-screen picks; he rejected that.
3. **Zero network after load.** No fetch, no WebRTC, no storage; the CSP enforces it.
4. **Works where claimed.** Current Chrome, Edge, Safari, Firefox, and Firefox on Ubuntu 22.04. A
   browser and platform is "supported" only after a run there (version, date) under State.
5. **Single file that opens from disk and hosts anywhere.**
6. **Public and clean.** Nothing personal or machine-specific reaches the repo or the site.

Live: https://tg-techie-agents.github.io/window-stream/ (Pages, deployed by
`.github/workflows/pages.yml` from the committed `dist/`). Source:
https://github.com/tg-techie-agents/window-stream

## Layout

- Vite + TypeScript: `index.html`, `src/view-main.ts`, `view.ts`, `capture.ts`, `save.ts`, `dom.ts`,
  `style.css`. `npm run build` typechecks and writes `dist/index.html`, one static file with
  everything inlined. `dist/` is committed: change `src/`, build, commit both.
- `scripts/scan.mjs` public-data and security scan; `scan-allow.json` its reviewed exceptions;
  `prepush.mjs` the gate; `hooks/` the git hooks. `test/` browser, hosted, static, scanner tests.

## Commands

- `npm run setup` once per clone. `npm test` typecheck, build, page invariants, scanner self-test.
  `npm run test:browser` Chrome with a fake capture source (flow and playback, not the picker) plus
  the file served from a nested path with a check that nothing but the document is requested.
  `npm run scan` strict scan; `npm run prepush` the whole gate (clean install, build, drift check,
  tests, `npm audit`). `WS_URL=<base url> node test/browser.test.mjs` tests a hosted copy.

## Publishing is gated, mechanically

`pre-commit` scans what is staged, `commit-msg` the message, `pre-push` runs `scripts/prepush.mjs`.
Do not bypass a hook; do not widen `scan-allow.json` without reading what the entry points at.
Machine-specific names live in `.scan-denylist.local` (gitignored); the strict scan refuses to run
without it. When a scan misses something, add its shape to `test/scan.test.mjs`.

## Conventions

- Commits are authored as the repository's public noreply identity, no harness or session
  trailers (the scanner rejects them). Run `git status` before staging; stage paths explicitly.
- Text from the page's own state goes in with `textContent`, never as markup.
- The version is `package.json`'s; bump it when the page's behaviour changes (the build puts it in the footer and a meta tag).
- README claims come from a recorded run; say "measured once" when it was.
- No licence has been chosen. Do not add one; it is the owner's call.

## State (2026-12-17)

v0.2.1 live. Run through Firefox's real picker (Firefox 153.9.0 ESR, Debian 13 container, v0.2.0; see
README): one window played live, Stop worked, Entire screen played. Chrome 159 (macOS): window and
whole-screen picks play with a fake source, Save returns the page as loaded. Firefox 162.0.1 on macOS:
the picker needs Screen Recording for Firefox.app in System Settings; the operator declined that
(2026-12-17 19:05) and said to test in a container, so do that: no macOS privacy switch, no use of his
screen. Container recipe that worked: `debian:stable-slim` on OrbStack's docker, `apt install
firefox-esr xvfb xdotool x11-apps imagemagick openbox`, Xvfb :99, openbox (Firefox lists windows only
with a window manager), `MOZ_DISABLE_CONTENT_SANDBOX=1`, drive with xdotool, screenshot with `import`.
Untested: Safari, Edge, Windows, Wayland.
