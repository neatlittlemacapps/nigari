// Checks Turn into's rule (spec 033, T056, research R7) without a browser:
// src/editor/turnInto.ts.
//
//   node scripts/check-turn-into.mjs
//
// Quiet when wrong: a field Turn into drops is gone from the stored page at
// the next save, and nobody sees it go until the block is turned back (a
// to-do that comes back unticked, the Notion test, SC-001).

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

const tmp = mkdtempSync(join(tmpdir(), 'nigari-turn-into-'));
try {
  const bundle = join(tmp, 'turnInto.mjs');
  execFileSync(join(root, 'node_modules/esbuild/bin/esbuild'), [join(root, 'src/editor/turnInto.ts'), '--bundle', '--format=esm', '--outfile=' + bundle], {
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  const { TEXT_KINDS, turnTargets, turnInto, applyPatch, isKind } = await import(bundle);

  // The list's own structure: the only fields Turn into may take off. Its
  // number (listStart) is worked out by the list plugin, never stored data.
  const STRUCTURE = new Set(['listStyleType', 'listStart', 'indent']);
  const derived = (b) => {
    const { listStart, ...rest } = b;
    return rest;
  };

  // One block of each kind, carrying every field a type of data-model.md
  // keeps, and one no type reads.
  const data = { id: 'b1', checked: true, start: 3, level: 2, tone: 'warning', emoji: '💡', isToggleable: true, textColor: 'red', other: 'kept', children: [{ text: 'Hello', bold: true }] };
  const shapes = {
    p: { type: 'p' },
    h1: { type: 'h1' },
    h2: { type: 'h2' },
    h3: { type: 'h3' },
    bullets: { type: 'p', listStyleType: 'disc', indent: 1, listStart: 1 },
    numbers: { type: 'p', listStyleType: 'decimal', indent: 1, listStart: 2 },
    todo: { type: 'p', listStyleType: 'todo', indent: 1 },
    toggle: { type: 'toggle' },
    quote: { type: 'blockquote' },
    callout: { type: 'callout' },
  };
  const sample = (kind) => ({ ...data, ...shapes[kind] });

  for (const a of TEXT_KINDS) {
    check(`a ${a} block is a ${a}`, isKind(sample(a), a), true);
    check(`a ${a} block is offered every other text kind`, turnTargets(sample(a)), TEXT_KINDS.filter((k) => k !== a));
    check(`a ${a} block is not turned into itself`, turnInto(sample(a), a), null);
    for (const b of TEXT_KINDS) {
      if (a === b) continue;
      const patch = turnInto(sample(a), b);
      const there = applyPatch(sample(a), patch);
      check(`${a} into ${b} is a ${b}`, isKind(there, b), true);
      check(`${a} into ${b} takes off only the list's structure`, patch.unset.filter((k) => !STRUCTURE.has(k)), []);
      const lost = Object.keys(sample(a)).filter((k) => k !== 'type' && !STRUCTURE.has(k) && JSON.stringify(there[k]) !== JSON.stringify(sample(a)[k]));
      check(`${a} into ${b} keeps every field of the block`, lost, []);
      const back = applyPatch(there, turnInto(there, a));
      check(`${a} into ${b} and back is the block it was`, derived(back), derived(sample(a)));
    }
  }

  // The Notion test, as data: ticked, into a bullet, back, still ticked.
  const ticked = { type: 'p', id: 't', listStyleType: 'todo', indent: 1, checked: true, children: [{ text: 'Buy milk' }] };
  const bullet = applyPatch(ticked, turnInto(ticked, 'bullets'));
  check('a ticked to-do turned into a bullet keeps its tick', bullet.checked, true);
  check('and turned back is ticked', applyPatch(bullet, turnInto(bullet, 'todo')).checked, true);
  const para = applyPatch(ticked, turnInto(ticked, 'p'));
  check('a ticked to-do turned into text keeps its tick', para.checked, true);
  check('and turned back is ticked', applyPatch(para, turnInto(para, 'todo')).checked, true);

  // Depth: a list counts from 1, any other block from 0 (data-model.md).
  const nested = { type: 'p', id: 'n', listStyleType: 'disc', indent: 2, children: [{ text: '' }] };
  check('a nested bullet turned into text stays one step in', applyPatch(nested, turnInto(nested, 'p')).indent, 1);
  check('a top-level bullet turned into text has no indent', 'indent' in applyPatch(sample('bullets'), turnInto(sample('bullets'), 'p')), false);
  check('a top-level paragraph turned into a list is at the top', applyPatch(sample('p'), turnInto(sample('p'), 'todo')).indent, 1);
  const indented = { type: 'p', id: 'i', indent: 1, children: [{ text: '' }] };
  check('an indented paragraph turned into a list stays one step in', applyPatch(indented, turnInto(indented, 'bullets')).indent, 2);
  check('a list turned into another list keeps its depth', applyPatch(nested, turnInto(nested, 'todo')).indent, 2);

  // The list plugin is on headings too ("- " at the start of one): such a
  // heading is a list, and turned into anything but a list it is not one.
  const listHeading = { type: 'h1', id: 'lh', listStyleType: 'disc', indent: 1, children: [{ text: 'x' }] };
  const asText = applyPatch(listHeading, turnInto(listHeading, 'p'));
  check('a heading in a list turned into text is no list', [asText.type, 'listStyleType' in asText, 'indent' in asText], ['p', false, false]);
  check('a heading in a list is offered the heading', turnTargets(listHeading).includes('h1'), true);
  const asHeading = applyPatch(listHeading, turnInto(listHeading, 'h1'));
  check('turned into the heading it is no list', [asHeading.type, 'listStyleType' in asHeading], ['h1', false]);
  check('a heading in a list turned into a bullet keeps its depth', applyPatch(listHeading, turnInto(listHeading, 'bullets')).indent, 1);

  // A callout is drawn without depth: no indent stays on it.
  check('a nested bullet turned into a callout has no indent', 'indent' in applyPatch(nested, turnInto(nested, 'callout')), false);
  check('an indented paragraph turned into a callout has no indent', 'indent' in applyPatch(indented, turnInto(indented, 'callout')), false);

  // A list style the menu does not name is none of the three lists.
  const alpha = { type: 'p', id: 'a', listStyleType: 'lower-alpha', indent: 1, children: [{ text: '' }] };
  check('a lower-alpha list is offered all three lists', turnTargets(alpha).filter((k) => ['bullets', 'numbers', 'todo'].includes(k)), ['bullets', 'numbers', 'todo']);

  // Blocks that would lose content as text are offered nothing.
  for (const type of ['table', 'column_group', 'column', 'code_block', 'code_line', 'img', 'video', 'audio', 'file', 'bookmark', 'mermaid', 'database', 'toc', 'subpages', 'hr', 'bn_block', 'tr', 'td']) {
    const b = { type, id: 'x', children: [{ text: '' }] };
    check(`a ${type} is offered no Turn into`, turnTargets(b), []);
    check(`a ${type} is not turned into text`, turnInto(b, 'p'), null);
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

const failed = out.filter((r) => !r.ok);
for (const r of failed) console.error(`✗ ${r.name}\n    got  ${r.got}\n    want ${r.want}`);
console.log(`check-turn-into: ${out.length - failed.length}/${out.length} ok`);
process.exit(failed.length ? 1 : 0);
