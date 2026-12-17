import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Two static pages, each one file with script and style inlined and a relative base, so each
// opens from disk and hosts at any path: dist/index.html (view a window here, no network code at
// all) and dist/pair.html (send a window to another machine). `vite build` makes the first and
// `vite build --mode pair` the second. The pages' CSP forbids every network request, so nothing
// may be left to load: the preload polyfill (which uses fetch) is off.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [viteSingleFile()],
  build: {
    target: 'es2020',
    modulePreload: false,
    assetsInlineLimit: Number.MAX_SAFE_INTEGER,
    sourcemap: false,
    emptyOutDir: mode !== 'pair',
    rollupOptions: mode === 'pair' ? { input: 'pair.html' } : { input: 'index.html' },
  },
}));
