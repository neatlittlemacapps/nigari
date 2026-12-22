// Checks what Notes mode lists (spec 034, US9): src/shell/notes.ts, against
// web/'s notes list and Tags section. Quiet when wrong: a list that leaves
// out a note, or shows a database's row as one, still looks like a list.
//
//   node scripts/check-notes.mjs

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

const tmp = mkdtempSync(join(tmpdir(), 'nigari-notes-'));
try {
  const bundle = join(tmp, 'notes.mjs');
  execFileSync(join(root, 'node_modules/esbuild/bin/esbuild'), [join(root, 'src/shell/notes.ts'), '--bundle', '--format=esm', '--outfile=' + bundle], {
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  globalThis.document = { documentElement: { lang: 'en' } };
  const { notesOf, tagsOf } = await import(bundle);

  const page = (id, extra = {}) => ({ id, type: 'doc', trashed: false, isTemplate: false, workspaceId: 'w', parentId: '', updatedAt: '2026-12-01T00:00:00Z', tags: [], ...extra });
  const pages = [
    page('old', { updatedAt: '2026-11-01T00:00:00Z', tags: ['Work'] }),
    page('new', { updatedAt: '2026-12-20T00:00:00Z', tags: ['work', 'ideas'] }),
    page('mid', { updatedAt: '2026-12-10T00:00:00Z', parentId: 'old' }),
    page('db', { type: 'collection', tags: ['work'] }),
    page('row', { parentId: 'db', tags: ['work'] }),
    page('rowChild', { parentId: 'row' }),
    page('gone', { trashed: true, tags: ['work'] }),
    page('tpl', { isTemplate: true }),
    page('elsewhere', { workspaceId: 'x', tags: ['work'] }),
  ];
  const ids = (l) => l.map((p) => p.id);

  check('the documents, newest first', ids(notesOf(pages, 'w', null)), ['new', 'mid', 'rowChild', 'old']);
  check('a tag, case aside', ids(notesOf(pages, 'w', 'WORK')), ['new', 'old']);
  check('a tag nobody carries', ids(notesOf(pages, 'w', 'none')), []);
  check('another workspace', ids(notesOf(pages, 'x', null)), ['elsewhere']);

  // Counted over the notes: the database, its row and the trashed page
  // carry work too, and are not listed.
  check('tags: one for Work and work, first spelling, counted over the notes', tagsOf(pages, 'w'), [
    { tag: 'work', count: 2 },
    { tag: 'ideas', count: 1 },
  ]);
  check('a tag count is what the filter then lists', tagsOf(pages, 'w')[0].count, notesOf(pages, 'w', 'work').length);
  check('a tag twice on one page counts once', tagsOf([page('a', { tags: ['x', 'X'] })], 'w'), [{ tag: 'x', count: 1 }]);
  check('ties by name', tagsOf([page('a', { tags: ['b', 'a'] })], 'w').map((t) => t.tag), ['a', 'b']);
  check('no tags', tagsOf([page('a')], 'w'), []);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

const bad = out.filter((c) => !c.ok);
for (const c of bad) console.error(`check-notes: ${c.name}\n  got  ${c.got}\n  want ${c.want}`);
if (bad.length) process.exit(1);
console.log(`check-notes: ${out.length} checks passed`);
