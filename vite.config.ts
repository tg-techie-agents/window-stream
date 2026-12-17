import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// The shipped artifact is one static file, dist/index.html: script and style inlined, relative
// base, so it opens from disk and can be hosted at any path (a Pages site, a folder, a CDN).
// The page's CSP forbids every network request, so nothing may be left to load: the preload
// polyfill (which uses fetch) is off.
export default defineConfig({
  base: './',
  plugins: [viteSingleFile()],
  build: { target: 'es2020', modulePreload: false, assetsInlineLimit: Number.MAX_SAFE_INTEGER, sourcemap: false },
});
