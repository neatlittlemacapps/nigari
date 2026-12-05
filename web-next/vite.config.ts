import { writeFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// dist/.gitkeep is committed so a checkout that has not built this folder still
// compiles (main.go embeds web-next/dist, and go:embed refuses a missing
// folder). Vite empties dist before each build, so the file is put back after
// it; without this, every build would show it as deleted in git.
const keepDist = (): Plugin => ({
  name: 'keep-dist',
  closeBundle() {
    writeFileSync(new URL('./dist/.gitkeep', import.meta.url), '');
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
  plugins: [react(), keepDist()],
  server: {
    proxy: {
      // xfwd: see web/vite.config.ts (the server's cross-origin check).
      '/api': { target: backend, changeOrigin: true, xfwd: true },
    },
  },
});
