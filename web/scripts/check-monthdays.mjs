// Asserts a calendar's rules (src/monthDays.ts, spec 036 R2 and R6).
//
//   node scripts/check-monthdays.mjs
//
// The ones that would hurt most: a day lost or shown twice in a month in which
// the clocks change, a week that starts on another day than the person's
// settings say, a time lost when a row is moved, and a row that is on no day
// and in no list. The whole runs in a time zone whose clocks change at
// midnight, where counting through local dates goes wrong.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.TZ = 'America/Santiago';
const here = dirname(fileURLToPath(import.meta.url));
const web = join(here, '..');
const tmp = mkdtempSync(join(tmpdir(), 'nigari-monthdays-'));
const bundle = join(tmp, 'monthDays.mjs');

try {
  try {
    execFileSync(join(web, 'node_modules/esbuild/bin/esbuild'), [join(web, 'src/monthDays.ts'), '--bundle', '--format=esm', '--outfile=' + bundle], { stdio: ['ignore', 'ignore', 'pipe'] });
  } catch (e) {
    console.error(String(e.stderr ?? e));
    process.exit(1);
  }
  const { addDays, addMonths, calendarProp, dateMovedTo, drawnOf, monthWeeks, realDay, rowsByDay } = await import(bundle);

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

  // Days and months.
  check('the next day over a year', addDays('2026-12-31', 1), '2027-01-01');
  check('a week back over a leap day', addDays('2028-03-06', -7), '2028-02-28');
  // Santiago's clocks go forward at midnight on 6 September 2026: that day has
  // no 00:00 there.
  check('over the night the clocks go forward', addDays('2026-09-05', 1), '2026-09-06');
  check('and out of it', addDays('2026-09-06', 1), '2026-09-07');
  check('the next month from the 31st', addMonths('2026-01-31', 1), '2026-02-01');
  check('back over a year', addMonths('2026-01-15', -1), '2025-12-01');
  check('twenty months on', addMonths('2026-12-01', 20), '2028-08-01');
  check('a year of two digits stays itself', [addDays('0026-01-01', -1), addMonths('0026-01-01', -1)], ['0025-12-31', '0025-12-01']);

  // A month's weeks.
  const ends = (weeks) => [weeks.length, weeks[0][0], weeks.at(-1)[6]];
  check('December 2026 from Monday', ends(monthWeeks('2026-12-24', 1)), [5, '2026-11-30', '2027-01-03']);
  check('and from Sunday', ends(monthWeeks('2026-12-24', 0)), [5, '2026-11-29', '2027-01-02']);
  check('and from Saturday', ends(monthWeeks('2026-12-24', 6)), [5, '2026-11-28', '2027-01-01']);
  check('a month of four weeks exactly', ends(monthWeeks('2027-02-01', 1)), [4, '2027-02-01', '2027-02-28']);
  check('a month over six weeks', ends(monthWeeks('2026-08-10', 1)), [6, '2026-07-27', '2026-09-06']);
  for (const month of ['2026-03-01', '2026-04-01', '2026-09-01', '2026-10-01']) {
    for (const start of [0, 1, 6]) {
      const days = monthWeeks(month, start).flat();
      check(`${month} from ${start}: each day once, in order`, days.every((d, i) => i === 0 || (addDays(days[i - 1], 1) === d && d > days[i - 1])), true);
      check(`${month} from ${start}: starts on that day`, new Date(`${days[0]}T00:00:00Z`).getUTCDay(), start);
    }
  }

  // Which date.
  const schema = [{ id: 'n', type: 'text' }, { id: 'a', type: 'date' }, { id: 'b', type: 'date' }];
  check('the date the view names', calendarProp({ dateProp: 'b' }, schema)?.id, 'b');
  check('none named: the first', calendarProp({}, schema)?.id, 'a');
  check('the named one is gone, or no date any more: the first', [calendarProp({ dateProp: 'gone' }, schema)?.id, calendarProp({ dateProp: 'n' }, schema)?.id], ['a', 'a']);
  check('no date at all', calendarProp({ dateProp: 'a' }, [schema[0]]) ?? null, null);

  // Rows on their days.
  check('a day with a time', realDay('2026-12-24T23:30'), '2026-12-24');
  check('no day a calendar has', [realDay('2026-02-31'), realDay('2026-13-01'), realDay('soon'), realDay(null), realDay(20261224)], [null, null, null, null, null]);
  const rows = [['x', '2026-12-24'], ['y', null], ['z', '2026-12-24T09:30'], ['w', '2026-02-31'], ['v', { start: '2026-12-25', end: '2026-12-27' }]].map(([id, d]) => ({ id, d }));
  const { days, undated } = rowsByDay(rows, (r) => r.d);
  check('each on its day, in order', [...days].map(([d, on]) => [d, on.map((r) => r.id)]), [['2026-12-24', ['x', 'z']], ['2026-12-25', ['v']]]);
  check('the rest are in the list', undated.map((r) => r.id), ['y', 'w']);

  // A full day.
  const all = ['a', 'b', 'c', 'd', 'e'];
  const drawn = (list, keep) => drawnOf(list, 3, (x) => x, keep).join('');
  check('as many as fit', drawn(['a', 'b', 'c']), 'abc');
  check('one more: the last line counts the rest', drawn(['a', 'b', 'c', 'd']), 'ab');
  check('the one in use is drawn', drawn(all, ['e']), 'ae');
  check('and stands where it stood', drawn(all, ['b']), 'ab');
  check('two of them', drawn(all, ['e', 'd']), 'de');
  check('never more than fit', drawn(all, ['c', 'd', 'e']), 'cd');
  check('the one asked for first stays, wherever it stands', drawn(all, ['e', 'b', 'a']), 'be');
  check('one asked for twice is one', drawn(all, ['e', 'e', 'c']), 'ce');

  // Moved to another day.
  check('a day', dateMovedTo('2026-12-24', '2026-12-31'), '2026-12-31');
  check('its time stays', dateMovedTo('2026-12-24T09:30', '2027-01-02'), '2027-01-02T09:30');
  check('also with seconds and a zone', dateMovedTo('2026-12-24T09:30:00Z', '2027-01-02'), '2027-01-02T09:30:00Z');
  check('over the clocks', dateMovedTo('2026-09-05T00:30', '2026-09-06'), '2026-09-06T00:30');
  check('one without a date gets one', [dateMovedTo(null, '2026-12-31'), dateMovedTo('', '2026-12-31'), dateMovedTo('soon', '2026-12-31')], ['2026-12-31', '2026-12-31', '2026-12-31']);
  check('with an end: as long as it was', dateMovedTo({ start: '2026-12-30T08:00', end: '2027-01-02T17:00' }, '2026-02-27'), { start: '2026-02-27T08:00', end: '2026-03-02T17:00' });
  check('an end that is none stays', dateMovedTo({ start: '2026-12-30', end: '' }, '2026-12-31'), { start: '2026-12-31', end: '' });

  if (failed) {
    console.error(`check-monthdays: ${failed} failed, ${passed} passed`);
    process.exitCode = 1;
  } else console.log(`check-monthdays: ${passed} checks passed`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
