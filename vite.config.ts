import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// One static page, dist/index.html, with script and style inlined and a relative base: it opens
// from disk, can be saved and used offline, and hosts at any path. Its CSP forbids every network
// request, so nothing may be left to load: the preload polyfill (which uses fetch) is off.
export default defineConfig({
  base: './',
  plugins: [viteSingleFile()],
  build: { target: 'es2020', modulePreload: false, assetsInlineLimit: Number.MAX_SAFE_INTEGER, sourcemap: false },
});
