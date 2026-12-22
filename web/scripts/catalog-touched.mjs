import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Which component catalogues a change can alter: `web`, `web-next`, both or
// neither (owner, 2026-12-22). CI drew and checked both on every pull
// request, a documents-only one included.
//
//   git diff --name-only <base>...HEAD | node web/scripts/catalog-touched.mjs
//
// prints the names, one a line. What a catalogue loads is read from its
// imports, not kept as a list: web-next's components also use a few files of
// web/src, and a list would have gone stale at the next one. No dependency is
// needed, so CI asks before it installs anything.
// check-catalogtouched.mjs holds this walk against esbuild's.

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const CATALOGUES = ['web', 'web-next'];

// What draws or checks a catalogue without being imported by it. The packages
// count: a Base UI upgrade changes every component and no file of ours.
const always = [
  '.github/workflows/ci.yml',
  'web/scripts/catalog-touched.mjs',
  'web/tests/catalog.mjs',
  'web/tests/fixture.mjs',
  'web/tests/package.json',
  'web/tests/package-lock.json',
];
const own = (name) => ['catalog.html', 'vite.catalog.config.ts', 'package.json', 'package-lock.json'].map((f) => `${name}/${f}`);

const IMPORT = /(?:\bfrom\s*|\bimport\s*\(?\s*|@import\s+(?:url\()?)['"](\.{1,2}\/[^'"]+)['"]/g;

function find(path) {
  for (const p of [path, `${path}.ts`, `${path}.tsx`, `${path}.mjs`, join(path, 'index.ts'), join(path, 'index.tsx')]) {
    if (existsSync(p) && /\.\w+$/.test(p)) return p;
  }
  return null;
}

/** The repository's files a catalogue loads, from its entry's imports on. */
export function loadedBy(name) {
  const seen = new Set();
  const walk = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    if (!/\.(tsx?|mjs|css)$/.test(file)) return;
    for (const [, to] of readFileSync(file, 'utf8').matchAll(IMPORT)) {
      const next = find(resolve(dirname(file), to.replace(/\?.*$/, '')));
      if (next) walk(next);
    }
  };
  walk(join(root, name, 'catalog/main.tsx'));
  return new Set([...seen].map((f) => relative(root, f)));
}

/** The catalogues these changed files (paths from the root) can alter. */
export function touched(files) {
  return CATALOGUES.filter((name) => {
    const loaded = loadedBy(name);
    return files.some((f) => always.includes(f) || own(name).includes(f) || f.startsWith('web/tokens/') || loaded.has(f));
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  for (const name of touched(readFileSync(0, 'utf8').split('\n').filter(Boolean))) console.log(name);
}
