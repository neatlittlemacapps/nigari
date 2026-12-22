import assert from 'node:assert/strict';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { CATALOGUES, loadedBy, touched } from './catalog-touched.mjs';

// catalog-touched.mjs decides whether CI draws a component catalogue at all.
// A file it misses is a component changed with nobody looking, so its walk of
// the imports must find every file esbuild loads.

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
for (const name of CATALOGUES) {
  const { metafile } = await build({
    entryPoints: [`${root}/${name}/catalog/main.tsx`],
    absWorkingDir: root,
    bundle: true,
    write: false,
    metafile: true,
    outdir: 'out',
    logLevel: 'silent',
    packages: 'external',
    external: ['tailwindcss', '*.woff2', '*.woff'],
  });
  const loaded = loadedBy(name);
  const missed = Object.keys(metafile.inputs).map((f) => relative(root, resolve(root, f))).filter((f) => !loaded.has(f));
  assert.deepEqual(missed, [], `${name}: loaded by the catalogue, not found by catalog-touched.mjs`);
}

const both = ['web', 'web-next'];
const is = (files, want, what) => assert.deepEqual(touched(files), want, what);
is(['docs/decisions.md', 'server/server.go', 'web-next/src/shell/Shell.tsx', 'web/src/App.tsx'], [], 'documents, the server and screens draw no component');
is(['web-next/src/ui/SearchBox.tsx'], ['web-next'], 'a component of web-next is its own catalogue only');
is(['web/src/ui/Button.css'], ['web'], 'a component style of web');
is(['web/src/columnWidths.ts'], ['web-next'], "a web/src file only web-next's components use");
is(['web/src/tokens.css'], both, 'tokens reach both');
is(['web/tokens/semantic.tokens.json'], both, 'and so do their sources');
is(['web-next/package-lock.json'], ['web-next'], 'an upgraded package');
is(['web/tests/catalog.mjs'], both, 'the catalogue test');
is([], [], 'nothing changed');

console.log('  catalogue: drawn when something it loads changed, for that frontend only; every loaded file is known');
