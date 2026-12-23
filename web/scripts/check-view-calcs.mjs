// Asserts the figure under a table's column (src/viewCalcs.ts, spec 035), and
// that the server allows exactly the calculations the interface can draw.
//
//   node scripts/check-view-calcs.mjs
//
// The names and the types each fits are written twice: the server refuses what
// does not fit (server/viewcalcs.go), the browser computes it. Were they to
// differ, a menu would offer a choice whose save is refused, or an agent could
// store one that no table draws.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'nigari-viewcalcs-'));
const bundle = join(tmp, 'viewCalcs.mjs');

try {
  try {
    execFileSync(
      join(web, 'node_modules/esbuild/bin/esbuild'),
      [join(web, 'src/viewCalcs.ts'), '--bundle', '--format=esm', '--outfile=' + bundle],
      { stdio: ['ignore', 'ignore', 'pipe'] },
    );
  } catch (e) {
    console.error(String(e.stderr ?? e));
    process.exit(1);
  }
  const { VIEW_CALCS, VIEW_CALC_TYPES, calcsFor, columnFigure } = await import(bundle);

  let failed = 0;
  let passed = 0;
  const check = (name, got, want) => {
    const g = JSON.stringify(got);
    const w = JSON.stringify(want);
    if (g === w) passed++;
    else {
      failed++;
      console.error(`  ✗ ${name}: got ${g}, want ${w}`);
    }
  };

  // ---- The server's two tables ----
  const go = readFileSync(join(web, '../server/viewcalcs.go'), 'utf8');
  const block = (name) => go.match(new RegExp(`var ${name} = [^{]*\\{\\n([\\s\\S]*?)\\n\\}`))?.[1] ?? '';
  const words = (s) => [...s.matchAll(/"([a-z_]+)"/g)].map((m) => m[1]);
  check('the names the server knows', words(block('viewCalcNames')), [...VIEW_CALCS]);
  const goTypes = Object.fromEntries(block('viewCalcTypes').split('\n').map((l) => words(l)).filter((w) => w.length).map(([n, ...t]) => [n, t]));
  check('the types the server allows', goTypes, VIEW_CALC_TYPES);

  // ---- The figures ----
  const fig = (values, type, calc) => {
    const f = columnFigure(values, type, calc);
    return f && [f.calc, f.value];
  };
  const nums = [3, '4', null, '', 1.5, 'n/a'];
  check('default of numbers', fig(nums, 'number'), ['sum', 8.5]);
  check('sum rounds the binary tail away', fig([0.1, 0.2], 'number', 'sum'), ['sum', 0.3]);
  check('avg counts only numbers', fig([1, 2, null, 6], 'number', 'avg'), ['avg', 3]);
  check('min', fig([3, -2, '', 5], 'formula', 'min'), ['min', -2]);
  check('max', fig([-3, -2, null], 'rollup', 'max'), ['max', -2]);
  check('a zero is a number', fig([0, 4], 'number', 'min'), ['min', 0]);
  check('no numbers, no sum', fig([null, ''], 'number'), null);
  check('no numbers, no maximum', fig([null], 'number', 'max'), null);
  check('default of the rest', fig(['a', '', null, 'b'], 'text'), ['filled', 2]);
  check('a default of zero is not drawn', fig(['', null], 'text'), null);
  check('a chosen filled of zero is', fig(['', null], 'text', 'filled'), ['filled', 0]);
  check('an unticked checkbox and an empty list are empty', fig([false, true], 'checkbox', 'empty'), ['empty', 1]);
  check('empty list', fig([[], ['x']], 'multiselect', 'empty'), ['empty', 1]);
  check('count', fig([null, 'x', ''], 'text', 'count'), ['count', 3]);
  check('percent filled', fig(['a', '', 'b'], 'text', 'percent_filled'), ['percent_filled', 67]);
  const mostly = (n) => Array.from({ length: 1000 }, (_, i) => (i < n ? 'a' : ''));
  check('nearly all is not all', fig(mostly(996), 'text', 'percent_filled'), ['percent_filled', 99]);
  check('nearly none is not none', fig(mostly(4), 'text', 'percent_filled'), ['percent_filled', 1]);
  check('all', fig(mostly(1000), 'text', 'percent_filled'), ['percent_filled', 100]);
  check('none filled', fig(mostly(0), 'text', 'percent_filled'), ['percent_filled', 0]);
  check('max rounds the binary tail away', fig([0.1 + 0.2], 'formula', 'max'), ['max', 0.3]);
  check('percent of no rows', fig([], 'text', 'percent_filled'), null);
  check('none', fig([1, 2], 'number', 'none'), null);
  const days = ['2026-03-14T09:30', '2026-01-02', null, { start: '2026-02-01', end: '2026-05-01' }];
  check('earliest', fig(days, 'date', 'earliest'), ['earliest', '2026-01-02']);
  check('latest reaches a range\'s end', fig(days, 'date', 'latest'), ['latest', '2026-05-01']);
  check('no dates, no earliest', fig([null, ''], 'date', 'earliest'), null);
  check('a choice that no longer fits is the default', fig(['a'], 'text', 'avg'), ['filled', 1]);
  check('an unknown name is the default', fig([1, 2], 'number', 'median'), ['sum', 3]);
  check('what a date offers', calcsFor('date'), ['none', 'count', 'filled', 'empty', 'percent_filled', 'earliest', 'latest']);
  check('many rows', fig(Array.from({ length: 300000 }, (_, i) => i), 'number', 'max'), ['max', 299999]);

  if (failed) {
    console.error(`  view calculations: ${failed} failed, ${passed} passed`);
    process.exit(1);
  }
  console.log(`  view calculations: ${passed} checks passed`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
