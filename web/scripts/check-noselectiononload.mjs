// Asserts that a page does not open with a whole block chosen
// (src/noSelectionOnLoad.ts, #532).
//
//   node scripts/check-noselectiononload.mjs
//
// Same shape as check-pagefallback.mjs: esbuild bundles the module once and it
// is imported. A fake editor stands in for BlockNote: it records where the
// caret is put and lets the test fire selection changes and the person's
// first click.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const web = join(here, '..');
const tmp = mkdtempSync(join(tmpdir(), 'nigari-noselection-'));
const bundle = join(tmp, 'noSelectionOnLoad.mjs');

try {
  try {
    execFileSync(
      join(web, 'node_modules/esbuild/bin/esbuild'),
      [join(web, 'src/noSelectionOnLoad.ts'), '--bundle', '--format=esm', '--outfile=' + bundle],
      { stdio: ['ignore', 'ignore', 'pipe'] },
    );
  } catch (e) {
    console.error(String(e.stderr ?? e));
    process.exit(1);
  }

  const { noSelectionOnLoad, choosesWholeBlock, firstTextBlock } = await import(bundle);
  const out = [];
  const check = (name, got, want) => out.push({ name, got: String(got), want: String(want) });

  // A DOM element stand-in: listeners by type, and a way to fire them.
  const inside = { where: 'editor' };
  const outside = { where: 'sidebar' };
  const fakeRoot = () => {
    const on = {};
    return {
      addEventListener: (type, fn) => ((on[type] ??= new Set()).add(fn)),
      removeEventListener: (type, fn) => on[type]?.delete(fn),
      fire: (type, target = inside) => on[type]?.forEach((fn) => fn({ target })),
      count: (type) => on[type]?.size ?? 0,
    };
  };
  const nodeSel = { node: { type: 'database' } };
  const textSel = { $head: 1 };
  const fakeEditor = (selection, blocks) => {
    const subs = new Set();
    const ed = {
      prosemirrorView: { state: { selection } },
      domElement: { ownerDocument: fakeRoot(), contains: (t) => t === inside },
      document: blocks,
      placed: [],
      remote: null,
      onSelectionChange: (cb, remote) => ((ed.remote = remote), subs.add(cb), () => subs.delete(cb)),
      setTextCursorPosition: (id, place) => {
        ed.placed.push(id + ':' + place);
        ed.prosemirrorView.state.selection = textSel;
      },
      select: (s) => {
        ed.prosemirrorView.state.selection = s;
        subs.forEach((cb) => cb());
      },
      subscribers: () => subs.size,
    };
    return ed;
  };
  const doc = [{ id: 'db', content: undefined }, { id: 'p', content: [] }];

  check('a node selection is a whole block', choosesWholeBlock(nodeSel), true);
  check('a text selection is not', choosesWholeBlock(textSel), false);
  check('the first block with text', firstTextBlock(doc), 'p');
  check('no block with text: none', firstTextBlock([{ id: 'db' }]), 'null');

  // On load: a database chosen at the start is moved to the first text line.
  let ed = fakeEditor(nodeSel, doc);
  let stop = noSelectionOnLoad(ed);
  check('chosen on load: moved', ed.placed.join(), 'p:start');
  check('remote changes are heard (a Yjs sync)', ed.remote, true);
  // A click outside the editor (the sidebar, a shortcut) does not end it.
  ed.domElement.ownerDocument.fire('pointerdown', outside);
  ed.select(nodeSel);
  check('a click elsewhere: still moved', ed.placed.length, 2);
  // Content arriving later chooses it again: moved again.
  ed.select(nodeSel);
  check('chosen again as content arrives: moved again', ed.placed.join(), 'p:start,p:start,p:start');
  // The person clicks the database: from then on, choosing it is theirs.
  ed.domElement.ownerDocument.fire('pointerdown');
  ed.select(nodeSel);
  check('chosen after a click: left alone', ed.placed.length, 3);
  stop();
  check('clean-up drops the subscription', ed.subscribers(), 0);
  check('clean-up drops the listeners', ed.domElement.ownerDocument.count('pointerdown') + ed.domElement.ownerDocument.count('keydown'), 0);

  // A key counts as touching the page too.
  ed = fakeEditor(textSel, doc);
  stop = noSelectionOnLoad(ed);
  check('a caret on load: nothing moved', ed.placed.length, 0);
  ed.domElement.ownerDocument.fire('keydown');
  ed.select(nodeSel);
  check('chosen with the arrow keys: left alone', ed.placed.length, 0);
  stop();

  const bad = out.filter((c) => c.got !== c.want);
  for (const c of bad) console.error(`  ✗ ${c.name}: got ${c.got}, want ${c.want}`);
  if (bad.length) process.exit(1);
  console.log(`  no selection on load: ${out.length} cases checked`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
