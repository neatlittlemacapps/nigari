import { existsSync, readdirSync, rmSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// dist/.gitkeep is committed so a checkout that has not built this folder still
// compiles (main.go embeds web-next/dist, and go:embed refuses a folder with
// no files). So Vite does not empty dist (emptyOutDir: false below); this
// clears the previous build except that file before a build starts. A build
// that then fails leaves .gitkeep in place, and Go still compiles.
const dist = new URL('./dist/', import.meta.url);
const keepDist = (): Plugin => ({
  name: 'keep-dist',
  apply: 'build',
  buildStart() {
    // No dist/ at all is nothing to clear: the image build's context leaves
    // it out (.dockerignore), and reading it there threw, so no image was
    // published from 2026-12-06 on (#1375). Vite creates it.
    if (!existsSync(dist)) return;
    for (const name of readdirSync(dist)) {
      if (name !== '.gitkeep') rmSync(new URL(name, dist), { recursive: true, force: true });
    }
  },
});

// The second frontend (spec 031), built beside web/ and served only with
// NIGARI_NEXT=1. Its development server talks to a running backend the same
// way web/'s does.
const backend = process.env.NIGARI_PROXY ?? 'http://localhost:8420';

// The release, from the same NIGARI_VERSION the server is stamped with, for
// the reason web/vite.config.ts gives: two numbers kept in sync by hand drift.
const version = process.env.NIGARI_VERSION ?? 'dev';

export default defineConfig({
  define: {
    __NIGARI_VERSION__: JSON.stringify(version),
  },
  build: { emptyOutDir: false },
  // web/src/lucideSet.ts (the icon picker's icons) imports lucide-react from
  // web/'s folder; this resolves it from here, so the build takes web-next's
  // own copy, the one its package.json and lockfile name.
  resolve: { dedupe: ['lucide-react', 'mermaid'] },
  // Tailwind (spec 032) runs here at build time only: its output is a plain
  // stylesheet in dist/, embedded like the rest. Its theme is src/theme.css,
  // written by web/scripts/build-tokens.mjs from the one set of tokens.
  plugins: [react(), tailwindcss(), keepDist()],
  server: {
    proxy: {
      // xfwd: see web/vite.config.ts (the server's cross-origin check).
      '/api': { target: backend, changeOrigin: true, xfwd: true },
      // The editor's live document (spec 033): nigari's own socket, proxied
      // as web/vite.config.ts does it. With changeOrigin the server's origin
      // check sees the page's origin against the backend's host and refuses
      // the socket (403).
      '/collab': { target: backend, ws: true },
    },
  },
});
