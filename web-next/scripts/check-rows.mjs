// Asserts the order of a database's rows and the tree of its sub-items
// (src/database/rowOrder.ts, spec 035 T048): loops, several parents, folded
// rows, a sub-item put beside another, and a moved row in its place before the
// server answers.
//
//   node scripts/check-rows.mjs

import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { build } = createRequire(createRequire(join(root, 'package.json')).resolve('vite'))('esbuild');
const tmp = mkdtempSync(join(tmpdir(), 'nigari-rows-'));
let failed = 0;
let passed = 0;
const check = (name, got, want) => {
  const [g, w] = [JSON.stringify(got), JSON.stringify(want)];
  if (g === w) return void passed++;
  failed++;
  console.error(`FAIL ${name}\n  got  ${g}\n  want ${w}`);
};
try {
  await build({ entryPoints: [join(root, 'src/database/rowOrder.ts')], bundle: true, format: 'esm', outfile: join(tmp, 'rowOrder.mjs'), logLevel: 'error' });
  const { byPlace, reordered, treeOf, withPlace } = await import(join(tmp, 'rowOrder.mjs'));

  // ---- The order by hand ----
  const at = (id, position) => ({ id, title: id, icon: '', props: {}, position });
  const ids = (rows) => byPlace(rows).map((r) => r.id).join('');
  const rows = [at('a', 1), at('b', 2), at('c', 3)];
  check('already in order: the same list', byPlace(rows) === rows, true);
  check('by place, one without comes last', ids([at('x'), at('c', 3), at('a', 1)]), 'acx');
  const moved = (id, anchor, side) => ids(withPlace(rows, id, { anchor, side }));
  check('after the first', moved('c', 'a', 'after'), 'acb');
  check('before the last', moved('a', 'c', 'before'), 'bac');
  check('before the first and after the last', [moved('c', 'a', 'before'), moved('a', 'c', 'after')], ['cab', 'bca']);
  check('beside itself, or one not here: nothing', [withPlace(rows, 'a', { anchor: 'a', side: 'after' }) === rows, withPlace(rows, 'a', { anchor: 'z', side: 'after' }) === rows, withPlace(rows, 'z', { anchor: 'a', side: 'after' }) === rows], [true, true, true]);

  // ---- The tree ----
  const row = (id, ...kids) => ({ id, title: id, icon: '', props: { k: kids } });
  const tree = (list, folded = []) => treeOf(list, 'k', new Set(folded)).map((t) => t.map((r) => `${r.path}${r.kids ? (r.kids === 'open' ? '+' : '-') : ''}`).join(' '));
  check('under their rows, in the relation\'s order', tree([row('a', 'c', 'b'), row('b'), row('c', 'd'), row('d'), row('e')]), ['a+ a/c+ a/c/d a/b', 'e']);
  check('folded, at one place', tree([row('a', 'c'), row('b', 'c'), row('c', 'd'), row('d')], ['a/c']), ['a+ a/c-', 'b+ b/c+ b/c/d']);
  check('one that is not here, or itself, is none', tree([row('a', 'z', 'a'), row('b')]), ['a', 'b']);
  check('named twice, drawn once', tree([row('a', 'b', 'b'), row('b')]), ['a+ a/b']);
  check('a loop is drawn from its first row, and stops', tree([row('a', 'b'), row('b', 'c'), row('c', 'a'), row('d')]), ['a+ a/b+ a/b/c', 'd']);
  check('a loop under another row', tree([row('b', 'c'), row('c', 'b'), row('a', 'b')]), ['a+ a/b+ a/b/c']);
  check('a loop\'s rows open once', tree([row('a', 'b', 'c'), row('b', 'a', 'c'), row('c', 'a', 'b')]), ['a+ a/b+ a/b/c a/c']);
  check('no loop: open under each', tree([row('a', 'c'), row('b', 'c'), row('c', 'd'), row('d')]), ['a+ a/c+ a/c/d', 'b+ b/c+ b/c/d']);
  const all = Array.from({ length: 40 }, (_, i) => `r${i}`);
  check('forty rows that all name each other', treeOf(all.map((id) => row(id, ...all)), 'k', new Set())[0].length < 1600, true);
  check('what it is under, and how deep', treeOf([row('a', 'b'), row('b')], 'k', new Set())[0].map((r) => [r.depth, r.under?.path ?? null]), [[0, null], [1, 'a']]);

  // ---- A sub-item beside another ----
  check('before and after', [reordered(['a', 'b', 'c'], 'c', { anchor: 'a', side: 'before' }), reordered(['a', 'b', 'c'], 'a', { anchor: 'b', side: 'after' })], [['c', 'a', 'b'], ['b', 'a', 'c']]);
  check('beside one that is gone: as it was', reordered(['a', 'b'], 'a', { anchor: 'z', side: 'after' }), ['a', 'b']);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
if (failed) process.exit(1);
console.log(`ok — rows: ${passed} checks.`);
