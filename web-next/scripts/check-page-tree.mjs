// Checks which page the sidebar shows where (spec 034, T010):
// src/shell/pageTree.ts.
//
//   node scripts/check-page-tree.mjs
//
// Quiet when wrong: a tree that leaves out a page, or shows one twice, still
// looks like a tree. web/ got the database-under-a-document case wrong twice
// (web/src/treeMode.ts), and its counts once disagreed with its trees.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = [];
const check = (name, got, want) => {
  const [g, w] = [JSON.stringify(got), JSON.stringify(want)];
  out.push({ name, got: g, want: w, ok: g === w });
};

const tmp = mkdtempSync(join(tmpdir(), 'nigari-page-tree-'));
try {
  const bundle = join(tmp, 'pageTree.mjs');
  execFileSync(join(root, 'node_modules/esbuild/bin/esbuild'), [join(root, 'src/shell/pageTree.ts'), '--bundle', '--format=esm', '--outfile=' + bundle], {
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  const { pageTree, ancestors } = await import(bundle);

  const page = (id, extra = {}) => ({ id, title: id, icon: '', updatedAt: '', trashed: false, type: 'doc', workspaceId: 'w', isTemplate: false, parentId: '', position: 0, ...extra });
  // ids and their shape: the nested ids show the tree as drawn.
  const shape = (nodes) => nodes.map((n) => (n.children.length ? { [n.id]: shape(n.children) } : n.id));

  const pages = [
    page('a', { position: 2 }),
    page('b', { position: 1 }),
    page('a1', { parentId: 'a', position: 1 }),
    page('a2', { parentId: 'a', position: 0, shared: true }),
    page('a2x', { parentId: 'a2' }),
    page('db', { type: 'collection', position: 3 }),
    page('dbUnderA', { type: 'collection', parentId: 'a', position: 5 }),
    page('rowPage', { parentId: 'db' }),
    page('underRow', { parentId: 'rowPage' }),
    page('dbInDb', { type: 'collection', parentId: 'db' }),
    page('tpl', { isTemplate: true }),
    page('tplChild', { parentId: 'a', isTemplate: true }),
    page('gone', { trashed: true }),
    page('orphan', { parentId: 'gone', position: 9 }),
    page('elsewhere', { workspaceId: 'v' }),
    // The same position: the id decides, the same way every time.
    page('t2', { parentId: 'b' }),
    page('t1', { parentId: 'b' }),
  ];

  const split = pageTree(pages, 'w', 'split');
  check('split: Documents in stored order, nested, no database, template, trashed page or other workspace',
    shape(split.docs), [{ b: ['t1', 't2'] }, { a: [{ a2: ['a2x'] }, 'a1'] }, 'orphan']);
  check('split: Collections holds every database not inside another, the one under a document too',
    shape(split.dbs), ['db', 'dbUnderA']);
  check('split: Documents counts every document outside a database', split.docCount, 8);
  check('split: Collections counts every database', split.dbCount, 3);

  const mixed = pageTree(pages, 'w', 'mixed');
  check('mixed: one tree, databases where they are filed, a database a leaf',
    shape(mixed.docs), [{ b: ['t1', 't2'] }, { a: [{ a2: ['a2x'] }, 'a1', 'dbUnderA'] }, 'db', 'orphan']);
  check('mixed: no Collections section', mixed.dbs, []);
  check('mixed: the count takes in the databases outside a database', mixed.docCount, 10);

  // A database under a document is in exactly one place in either mode (FR-016).
  const count = (nodes, id) => nodes.reduce((n, x) => n + (x.id === id ? 1 : 0) + count(x.children, id), 0);
  check('split: a database under a document shows once', count(split.docs, 'dbUnderA') + count(split.dbs, 'dbUnderA'), 1);
  check('mixed: a database under a document shows once', count(mixed.docs, 'dbUnderA'), 1);

  check('the shared mark comes through', split.docs[1].children[0].shared, true);
  check('the parents of a deep page, nearest first', ancestors(split.parentOf, 'a2x'), ['a2', 'a']);
  check('a page at the top has none', ancestors(split.parentOf, 'a'), []);
  check('a page whose parent is trashed is at the top', ancestors(split.parentOf, 'orphan'), []);

  // Parents that point at each other (a broken store) must not hang the sidebar.
  const loop = pageTree([page('x', { parentId: 'y' }), page('y', { parentId: 'x' })], 'w', 'split');
  check('a loop in parents draws nothing and ends', shape(loop.docs), []);
  check('ancestors of a loop end', ancestors(loop.parentOf, 'x'), ['y']);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

const bad = out.filter((c) => !c.ok);
for (const c of bad) console.error(`check-page-tree: ${c.name}\n  got  ${c.got}\n  want ${c.want}`);
if (bad.length) process.exit(1);
console.log(`check-page-tree: ${out.length} checks passed`);
