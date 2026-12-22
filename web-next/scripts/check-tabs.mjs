// Checks the document tabs' rules (spec 034, US8): src/shell/tabs.ts, against
// what web/ does (web/src/App.tsx: navigate, openInNewTab, closeTab,
// cycleTab, the popstate handler). The two frontends share the tabs a person
// has open (nigari-tabs) and the history entries; a rule that drifts makes the
// same tabs behave differently in each.
//
//   node scripts/check-tabs.mjs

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

const tmp = mkdtempSync(join(tmpdir(), 'nigari-tabs-'));
try {
  const bundle = join(tmp, 'tabs.mjs');
  execFileSync(join(root, 'node_modules/esbuild/bin/esbuild'), [join(root, 'src/shell/tabs.ts'), '--bundle', '--format=esm', '--outfile=' + bundle], {
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  const { opened, openedBeside, closed, cycled, readTabState } = await import(bundle);

  check('a page with a tab: the tabs stay', opened(['a', 'b'], 'a', 'b'), ['a', 'b']);
  check('a page without: it takes the place of the one on screen', opened(['a', 'b', 'c'], 'b', 'x'), ['a', 'x', 'c']);
  check('none on screen (home): added at the end', opened(['a', 'b'], null, 'x'), ['a', 'b', 'x']);
  check('the first page opened is the first tab', opened([], null, 'a'), ['a']);

  check('in a new tab: right after the one on screen', openedBeside(['a', 'b', 'c'], 'a', 'x'), ['a', 'x', 'b', 'c']);
  check('in a new tab from home: at the end', openedBeside(['a'], null, 'x'), ['a', 'x']);
  check('in a new tab, already one: the tabs stay', openedBeside(['a', 'b'], 'a', 'b'), ['a', 'b']);

  check('closing the middle one on screen: the next slides in', closed(['a', 'b', 'c'], 'b', 'b'), { tabs: ['a', 'c'], active: 'c' });
  check('closing the last one on screen: the one before', closed(['a', 'b', 'c'], 'c', 'c'), { tabs: ['a', 'b'], active: 'b' });
  check('closing the only one: the home screen', closed(['a'], 'a', 'a'), { tabs: [], active: null });
  check('closing another: the page on screen stays', closed(['a', 'b', 'c'], 'a', 'c'), { tabs: ['a', 'b'], active: 'a' });
  check('closing one not open: nothing changes', closed(['a'], 'a', 'z'), { tabs: ['a'], active: 'a' });

  check('→ moves on', cycled(['a', 'b', 'c'], 'a', 1), 'b');
  check('→ from the last goes round', cycled(['a', 'b', 'c'], 'c', 1), 'a');
  check('← from the first goes round', cycled(['a', 'b', 'c'], 'a', -1), 'c');
  check('from home, → is the first', cycled(['a', 'b'], null, 1), 'a');
  check('from home, ← is the last', cycled(['a', 'b', 'c'], null, -1), 'c');
  check('one tab: the keys are not taken', cycled(['a'], 'a', 1), null);

  check('a history entry web/ wrote', readTabState({ tabs: ['a', 'b'], active: 'b' }), { tabs: ['a', 'b'], active: 'b' });
  check('home in an entry', readTabState({ tabs: ['a'], active: null }), { tabs: ['a'], active: null });
  check('an entry with no tabs (a first load)', readTabState(null), null);
  check('a peek entry without tabs', readTabState({ peek: 'x' }), null);
  check('junk in the list is dropped', readTabState({ tabs: ['a', 3, null], active: 'a' }), { tabs: ['a'], active: 'a' });
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

const bad = out.filter((c) => !c.ok);
for (const c of bad) console.error(`check-tabs: ${c.name}\n  got  ${c.got}\n  want ${c.want}`);
if (bad.length) process.exit(1);
console.log(`check-tabs: ${out.length} checks passed`);
