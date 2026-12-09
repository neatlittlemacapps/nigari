import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// The component catalogue, for development and for web/tests/catalog.mjs.
//
//   npx vite --config vite.catalog.config.ts     # then open /catalog.html
//
// A config of its own, as in web/: the tests start it without the app's proxy
// to a backend, and the production build (vite.config.ts, index.html only)
// never picks the catalogue up (spec 032, research R6).
export default defineConfig({
  define: { __NIGARI_VERSION__: JSON.stringify('catalog') },
  plugins: [react(), tailwindcss()],
  resolve: { dedupe: ['lucide-react', 'mermaid'] }, // as vite.config.ts
  server: { open: process.env.CI ? false : '/catalog.html' },
});
