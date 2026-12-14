// Checks how an outside write is turned into changes to an open page
// (src/outsideWrite.ts, spec 030).
//
//   node scripts/check-outside-write.mjs
//
// The server hands one open editor the page's body before and after an
// agent's write, and the editor changes only what the write changed. The
// decisions worth guarding are pure, and a wrong one is quiet: a whole page
// replaced for a one-word fix (every cursor jumps), or a person's unsaved
// typing in another paragraph erased, or a conflict that files no copy and
// loses their text. Each case below applies the plan to the live blocks and
// compares the result, so a plan that is "valid" but wrong fails too.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const web = join(here, '..');

const out = [];
const check = (name, got, want) =>
  out.push({ name, got: String(got), want: String(want), ok: String(got) === String(want) });

const tmp = mkdtempSync(join(tmpdir(), 'nigari-outside-'));
const bundle = join(tmp, 'outsideWrite.mjs');
try {
  try {
    execFileSync(
      join(web, 'node_modules/esbuild/bin/esbuild'),
      [join(web, 'src/outsideWrite.ts'), '--bundle', '--format=esm', '--outfile=' + bundle],
      { stdio: ['ignore', 'ignore', 'pipe'] },
    );
  } catch (e) {
    console.error(String(e.stderr ?? e));
    process.exit(1);
  }
  const { planOutsideWrite } = await import(bundle);

  const p = (id, text) => ({ id, type: 'paragraph', props: {}, content: [{ type: 'text', text }], children: [] });
  const noId = (text) => ({ type: 'paragraph', props: {}, content: [{ type: 'text', text }], children: [] });
  let n = 0;
  const newId = () => `new${++n}`;

  // Applies a plan the way Editor.tsx does, on plain blocks.
  const apply = (live, steps) => {
    let doc = live.map((b) => ({ ...b }));
    for (const s of steps) {
      if (s.kind === 'remove') doc = doc.filter((b) => b.id !== s.id);
      else if (s.kind === 'replace') doc = doc.map((b) => (b.id === s.id ? { ...s.block, id: b.id } : b));
      else if (s.after) doc.splice(doc.findIndex((b) => b.id === s.after) + 1, 0, s.block);
      else if (s.before) doc.splice(doc.findIndex((b) => b.id === s.before), 0, s.block);
      else doc.push(s.block);
    }
    return doc;
  };
  const texts = (doc) => doc.map((b) => b.content[0].text).join('|');
  const ids = (doc) => doc.map((b) => b.id).join('|');

  // ---- one changed word ----
  {
    const before = [p('a', 'one'), p('b', 'two'), p('c', 'three')];
    const after = [p('a', 'one'), p('b', 'TWO'), p('c', 'three')];
    const plan = planOutsideWrite(before, after, before, newId);
    check('a changed word is one step', plan.steps.length, 1);
    check('a changed word replaces only its block', plan.steps[0]?.kind + ':' + plan.steps[0]?.id, 'replace:b');
    const doc = apply(before, plan.steps);
    check('a changed word lands', texts(doc), 'one|TWO|three');
    check('a changed word keeps every id', ids(doc), 'a|b|c');
    check('no typing, no conflict', plan.conflict, false);
  }

  // ---- append and prepend ----
  {
    const before = [p('a', 'one'), p('b', 'two')];
    const plan = planOutsideWrite(before, [...before, noId('three'), noId('four')], before, newId);
    check('an append is one insert per block', plan.steps.map((s) => s.kind).join(','), 'insert,insert');
    check('an append lands at the end, in order', texts(apply(before, plan.steps)), 'one|two|three|four');
    const pre = planOutsideWrite(before, [noId('zero'), noId('half'), ...before], before, newId);
    check('a prepend lands at the start, in order', texts(apply(before, pre.steps)), 'zero|half|one|two');
    const empty = planOutsideWrite([], [noId('first')], [], newId);
    check('a write into an empty page', texts(apply([], empty.steps)), 'first');
  }

  // ---- removal ----
  {
    const before = [p('a', 'one'), p('b', 'two'), p('c', 'three')];
    const plan = planOutsideWrite(before, [p('a', 'one'), p('c', 'three')], before, newId);
    check('a removal removes its block', plan.steps.map((s) => s.kind + ':' + s.id).join(','), 'remove:b');
  }

  // ---- a Markdown rewrite: every id new ----
  // Matched by content, only the changed block is touched. Matched by id
  // alone, the whole page would be replaced and every cursor would jump.
  {
    const before = [p('a', 'one'), p('b', 'two'), p('c', 'three')];
    const after = [noId('one'), noId('two, edited'), noId('three')];
    const plan = planOutsideWrite(before, after, before, newId);
    const doc = apply(before, plan.steps);
    check('a rewrite with new ids lands', texts(doc), 'one|two, edited|three');
    check('a rewrite with new ids keeps the untouched blocks', [doc[0].id, doc[2].id].join('|'), 'a|c');
    check('a rewrite with new ids changes two blocks at most', plan.steps.length <= 2, true);
  }

  // ---- a reworded block in a Markdown rewrite stays the same block ----
  // Removed and re-inserted, it would get a new id, and a caret in it would
  // be thrown out.
  {
    const before = [p('a', 'one'), p('b', 'two'), p('c', 'three')];
    const after = [noId('one'), noId('two, reworded'), noId('three')];
    const plan = planOutsideWrite(before, after, before, newId);
    check('a reworded block is replaced in place', plan.steps.map((s) => s.kind + ':' + s.id).join(','), 'replace:b');
    const tail = planOutsideWrite(before, [noId('one'), noId('two'), noId('THREE'), noId('four')], before, newId);
    check('a reworded last block plus an append', tail.steps.map((s) => s.kind).join(','), 'replace,insert');
    check('a reworded last block plus an append lands', texts(apply(before, tail.steps)), 'one|two|THREE|four');
  }

  // ---- what people typed since the last autosave ----
  {
    const before = [p('a', 'one'), p('b', 'two'), p('c', 'three')];
    const after = [p('a', 'one'), p('b', 'two'), p('c', 'THREE')];
    // Typing in block a, and a new block x nobody has saved yet.
    const live = [p('a', 'one and more'), p('x', 'unsaved'), p('b', 'two'), p('c', 'three')];
    const plan = planOutsideWrite(before, after, live, newId);
    const doc = apply(live, plan.steps);
    check('typing in another block is kept', texts(doc), 'one and more|unsaved|two|THREE');
    check('typing in another block is no conflict', plan.conflict, false);
  }

  // ---- a conflict: typing in the block the write changed ----
  {
    const before = [p('a', 'one'), p('b', 'two')];
    const after = [p('a', 'one'), p('b', 'TWO')];
    const live = [p('a', 'one'), p('b', 'two and typing')];
    const plan = planOutsideWrite(before, after, live, newId);
    check('typing in a changed block is a conflict', plan.conflict, true);
    check('the write wins in a conflict', texts(apply(live, plan.steps)), 'one|TWO');
    const removed = planOutsideWrite(before, [p('a', 'one')], live, newId);
    check('typing in a removed block is a conflict', removed.conflict, true);
  }

  // ---- the live document lost a block the write changed ----
  {
    const before = [p('a', 'one'), p('b', 'two')];
    const after = [p('a', 'one'), p('b', 'TWO')];
    const live = [p('a', 'one')];
    const plan = planOutsideWrite(before, after, live, newId);
    check('a block deleted live stays deleted', texts(apply(live, plan.steps)), 'one');
  }

  // ---- equal blocks (empty paragraphs) pair in order ----
  {
    const before = [p('a', ''), p('b', 'x'), p('c', '')];
    const after = [noId(''), noId('x'), noId(''), noId('y')];
    const plan = planOutsideWrite(before, after, before, newId);
    check('equal blocks pair in order', texts(apply(before, plan.steps)), '|x||y');
    check('equal blocks need one insert only', plan.steps.length, 1);
  }

  // ---- the new editor's blocks (spec 033, T067) ----
  // Elements, not BlockNote blocks: text in `children`, fields on the block.
  // On a converted instance the server gives every block of an agent's
  // Markdown a fresh id (toPlate), so a rewrite matches by content there.
  {
    const el = (id, text, extra = {}) => ({ id, type: 'p', ...extra, children: [{ text }] });
    const elTexts = (doc) => doc.map((b) => (b.children ?? []).map((c) => c.text ?? '').join('')).join('|');
    const before = [el('a', 'one'), el('b', 'two', { listStyleType: 'todo', checked: true }), el('c', 'three')];
    const after = [el('x1', 'one'), el('x2', 'two', { listStyleType: 'todo', checked: true }), el('x3', 'three, edited')];
    const live = [el('a', 'one, typed'), before[1], before[2]];
    const plan = planOutsideWrite(before, after, live, newId);
    check('new shape: a rewrite with fresh ids changes only the block it changed', plan.steps.map((s) => s.kind + ':' + s.id).join(','), 'replace:c');
    const doc = apply(live, plan.steps);
    check('new shape: typing in an untouched block stays', elTexts(doc), 'one, typed|two|three, edited');
    check('new shape: every block keeps its id', ids(doc), 'a|b|c');
    check('new shape: a field the write keeps is not a change', doc[1].checked, true);
    check('new shape: typing elsewhere is no conflict', plan.conflict, false);
    const typedThere = planOutsideWrite(before, after, [before[0], before[1], el('c', 'three, typed')], newId);
    check('new shape: typing in the block the write changes is a conflict', typedThere.conflict, true);

    // A layout is one top-level block: a change in a column replaces the
    // layout, and a layout the write leaves alone is left alone.
    const cols = (id, left, right) => ({
      id, type: 'column_group', count: 2, widths: '',
      children: [{ type: 'column', children: [el(id + 'l', left)] }, { type: 'column', children: [el(id + 'r', right)] }],
    });
    const lb = [el('t', 'top'), cols('g', 'left', 'right')];
    const changed = planOutsideWrite(lb, [el('t2', 'top'), cols('g', 'left', 'right, edited')], lb, newId);
    check('new shape: a change inside a column replaces its layout', changed.steps.map((s) => s.kind + ':' + s.id).join(','), 'replace:g');
    const untouched = planOutsideWrite(lb, [el('t2', 'top, edited'), cols('g2', 'left', 'right')], lb, newId);
    check('new shape: a layout the write leaves alone stays', untouched.steps.map((s) => s.kind + ':' + s.id).join(','), 'replace:t');
  }

  // ---- a large page plans fast (SC-002 leaves no room for a slow plan) ----
  {
    const before = Array.from({ length: 3000 }, (_, i) => p('b' + i, 'paragraph ' + i));
    const after = before.map((b, i) => (i === 1500 ? p(b.id, 'changed') : noId('paragraph ' + i)));
    // One warm-up run, then the median of five. A single cold run timed the
    // JIT's warm-up as much as the planner and failed at random on a busy
    // machine (51–65 ms with the planner unchanged, #1358). The bar stays at
    // 50 ms (owner, 2026-12-08); only the measurement is steadier.
    let plan = planOutsideWrite(before, after, before, newId);
    const runs = [];
    for (let i = 0; i < 5; i++) {
      const t0 = performance.now();
      plan = planOutsideWrite(before, after, before, newId);
      runs.push(performance.now() - t0);
    }
    const ms = runs.sort((a, b) => a - b)[2];
    check('a 3,000-block rewrite plans in under 50 ms (median of 5)', ms < 50 ? 'yes' : `no (${ms.toFixed(1)} ms)`, 'yes');
    check('a 3,000-block rewrite changes one block', plan.steps.length, 1);
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

const failed = out.filter((r) => !r.ok);
for (const r of failed) console.error(`  ✗ ${r.name}: got ${r.got}, want ${r.want}`);
if (failed.length) {
  console.error(`outside-write: ${failed.length} of ${out.length} failed`);
  process.exit(1);
}
console.log(`  outside-write: ${out.length} cases`);
