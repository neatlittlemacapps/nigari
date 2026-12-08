// Caps the main chunk, gzipped, at bundleGzip in web/tokens/budgets.json.
//
//   npx vite build && node scripts/check-bundle.mjs
//
// The design system adds a headless component library (Base UI) to a bundle
// that already carries Mantine for the editor. Imported per component it
// should cost little, but "should" is how bundles grow: the main chunk was
// 528,706 B gzip on main at 2a28bc4, and spec 001 allows the whole feature
// 60 KB on top (research P8, FR-019). The plan's first baseline, 790,888 B,
// was a measuring mistake that this script, run for the first time, exposed.
// Run after a build, so not part of npm run check, which does not build; CI and
// the gate run it when web/dist exists.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const assets = join(web, 'dist/assets');
const { bundleGzip, nextBundleGzip, nextEditorGzip } = JSON.parse(readFileSync(join(web, 'tokens/budgets.json'), 'utf8'));

let files;
try {
  files = readdirSync(assets).filter((f) => /^index-.*\.js$/.test(f));
} catch {
  console.error('bundle: no web/dist/assets. Build first: npx vite build');
  process.exit(1);
}
if (!files.length) {
  console.error('bundle: no index-*.js in web/dist/assets');
  process.exit(1);
}

// The main chunk is the largest index-*.js; Mermaid and the icon sets are
// split into chunks of their own already.
const main = files.map((f) => join(assets, f)).sort((a, b) => statSync(b).size - statSync(a).size)[0];
const raw = readFileSync(main);
const gz = gzipSync(raw, { level: 9 }).length;
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;

if (gz > bundleGzip) {
  console.error(`bundle: main chunk is ${gz.toLocaleString('en')} B gzip (${kb(gz)}), over its cap of ${bundleGzip.toLocaleString('en')} B. Import components per module (@base-ui/react/dialog), not from the package root.`); // i18n-ok: build output
  process.exit(1);
}
console.log(`  bundle: main chunk ${raw.length.toLocaleString('en')} B, ${gz.toLocaleString('en')} B gzip, ${kb(bundleGzip - gz)} under the cap`); // i18n-ok: build output

// The second frontend (web-next/, spec 031) gets the same kind of cap, but its
// own (nextBundleGzip in budgets.json, with its measurement): it is a separate
// bundle with a separate baseline. A checkout may not have built it, so a
// missing folder is a note, not a failure.
const nextAssets = join(web, '../web-next/dist/assets');
let nextFiles = [];
try {
  nextFiles = readdirSync(nextAssets).filter((f) => /^index-.*\.js$/.test(f));
} catch {
  console.log('  bundle (web-next): web-next/dist/assets not built, skipped'); // i18n-ok: build output
}
if (nextFiles.length) {
  const nextMain = nextFiles.map((f) => join(nextAssets, f)).sort((a, b) => statSync(b).size - statSync(a).size)[0];
  const nextRaw = readFileSync(nextMain);
  const nextGz = gzipSync(nextRaw, { level: 9 }).length;
  if (nextGz > nextBundleGzip) {
    console.error(`bundle (web-next): main chunk is ${nextGz.toLocaleString('en')} B gzip (${kb(nextGz)}), over its cap of ${nextBundleGzip.toLocaleString('en')} B.`); // i18n-ok: build output
    process.exit(1);
  }
  console.log(`  bundle (web-next): main chunk ${nextRaw.length.toLocaleString('en')} B, ${nextGz.toLocaleString('en')} B gzip, ${kb(nextBundleGzip - nextGz)} under the cap`); // i18n-ok: build output

  // The editor (spec 033, T040) is a chunk of its own, loaded when a page
  // opens, so the page list does not wait for it. It gets its own cap: Plate,
  // Slate and Yjs are most of it, and a dependency that drags in more (the
  // Hocuspocus and WebRTC clients @platejs/yjs imports, docs/decisions.md)
  // should fail here rather than ship. No editor chunk at all means the
  // lazy import was lost and the editor went into the main chunk.
  const editors = readdirSync(nextAssets).filter((f) => /^Editor-.*\.js$/.test(f));
  if (editors.length !== 1) {
    console.error(`bundle (web-next): expected one Editor-*.js chunk, found ${editors.length}. The page screen loads the editor lazily (pages/PageScreen.tsx).`); // i18n-ok: build output
    process.exit(1);
  }
  const edRaw = readFileSync(join(nextAssets, editors[0]));
  const edGz = gzipSync(edRaw, { level: 9 }).length;
  if (edGz > nextEditorGzip) {
    console.error(`bundle (web-next): editor chunk is ${edGz.toLocaleString('en')} B gzip (${kb(edGz)}), over its cap of ${nextEditorGzip.toLocaleString('en')} B.`); // i18n-ok: build output
    process.exit(1);
  }
  console.log(`  bundle (web-next): editor chunk ${edRaw.length.toLocaleString('en')} B, ${edGz.toLocaleString('en')} B gzip, ${kb(nextEditorGzip - edGz)} under the cap`); // i18n-ok: build output
}
