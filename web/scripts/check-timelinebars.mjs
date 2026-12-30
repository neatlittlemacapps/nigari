// Asserts a timeline's rules (src/timelineBars.ts, spec 036 R2, R4 and R6).
//
//   node scripts/check-timelinebars.mjs
//
// The ones that would hurt most: an end stored before its start, a time lost
// when a bar is moved, a bar that gets longer on the way, and a day drawn at
// two places. As check-monthdays.mjs, it runs in a time zone whose clocks
// change at midnight.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.TZ = 'America/Santiago';
const here = dirname(fileURLToPath(import.meta.url));
const web = join(here, '..');
const tmp = mkdtempSync(join(tmpdir(), 'nigari-timelinebars-'));
const bundle = join(tmp, 'timelineBars.mjs');

try {
  try {
    execFileSync(join(web, 'node_modules/esbuild/bin/esbuild'), [join(web, 'src/timelineBars.ts'), '--bundle', '--format=esm', '--outfile=' + bundle], { stdio: ['ignore', 'ignore', 'pipe'] });
  } catch (e) {
    console.error(String(e.stderr ?? e));
    process.exit(1);
  }
  const { axisOf, barDragged, barFrom, barOf, barWrites, dayAt, endX, rangeOf, scaleFor, ticksOf, timelineProps, xOf } = await import(bundle);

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
  const bar = (from, to = from) => ({ from, to });

  // Which dates.
  const schema = [{ id: 'n', type: 'text' }, { id: 'a', type: 'date' }, { id: 'b', type: 'date' }];
  const ids = (view) => {
    const { start, end } = timelineProps(view, schema);
    return [start?.id ?? null, end?.id ?? null];
  };
  check('the two the view names', ids({ dateProp: 'b', endDateProp: 'a' }), ['b', 'a']);
  check('no end named: none', ids({ dateProp: 'a' }), ['a', null]);
  check('an end that is gone, no date, or the start itself', [ids({ endDateProp: 'gone' }), ids({ endDateProp: 'n' }), ids({ endDateProp: 'a' })], [['a', null], ['a', null], ['a', null]]);

  // A row's bar.
  check('from its start to its end', barOf('2026-12-24', '2026-12-28'), bar('2026-12-24', '2026-12-28'));
  check('times are not read as days', barOf('2026-12-24T23:30', '2026-12-28T00:10'), bar('2026-12-24', '2026-12-28'));
  check('no end: a day', [barOf('2026-12-24'), barOf('2026-12-24', ''), barOf('2026-12-24', '2026-02-31')], Array(3).fill(bar('2026-12-24')));
  check('an end before the start: a day', [barOf('2026-12-24', '2026-12-20'), barOf('2026-12-24T14:00', '2026-12-24T09:00')], Array(2).fill(bar('2026-12-24')));
  check('no start: no bar', [barOf(null, '2026-12-28'), barOf('2026-02-31', '2026-12-28')], [null, null]);
  check('a date that holds its end', barOf({ start: '2026-12-24', end: '2026-12-26' }), bar('2026-12-24', '2026-12-26'));

  // Dragged.
  const both = ['2026-12-24T14:00', '2026-12-28T09:00'];
  const long = barOf(...both);
  check('moved: as long as it was', barDragged(long, 'bar', 5, ...both), bar('2026-12-29', '2027-01-02'));
  check('its start alone', barDragged(long, 'from', -3, ...both), bar('2026-12-21', '2026-12-28'));
  check('its end alone', barDragged(long, 'to', 3, ...both), bar('2026-12-24', '2026-12-31'));
  check('the start goes no further than the end', barDragged(bar('2026-12-24', '2026-12-28'), 'from', 40, '2026-12-24', '2026-12-28'), bar('2026-12-28'));
  check('nor the end than the start', barDragged(bar('2026-12-24', '2026-12-28'), 'to', -40, '2026-12-24', '2026-12-28'), bar('2026-12-24'));
  check('a day before it where the times would be the wrong way round', [barDragged(long, 'from', 40, ...both), barDragged(long, 'to', -40, ...both)], [bar('2026-12-27', '2026-12-28'), bar('2026-12-24', '2026-12-25')]);
  check('over the clocks', barDragged(bar('2026-09-04', '2026-09-05'), 'bar', 1), bar('2026-09-05', '2026-09-06'));

  // What it stores.
  const two = { start: 's', end: 'e' };
  const writes = (s, e, next, view = two) => barWrites(view, { s, e }, barOf(s, view.end && e), next);
  check('moved: both, with their times', writes(...both, bar('2026-12-29', '2027-01-02')), { s: '2026-12-29T14:00', e: '2027-01-02T09:00' });
  check('one end: only that one', [writes(...both, bar('2026-12-21', '2026-12-28')), writes(...both, bar('2026-12-24', '2026-12-31'))], [{ s: '2026-12-21T14:00' }, { e: '2026-12-31T09:00' }]);
  check('back where it was: nothing', writes(...both, long), {});
  check('a row without an end moves without one', writes('2026-12-24', null, bar('2026-12-26')), { s: '2026-12-26' });
  check('its end dragged out makes one', writes('2026-12-24', null, bar('2026-12-24', '2026-12-26')), { e: '2026-12-26' });
  check('its start dragged out keeps the day it was as the end', writes('2026-12-24T08:00', null, bar('2026-12-20', '2026-12-24')), { s: '2026-12-20T08:00', e: '2026-12-24' });
  check('an end before its start is put right on the way', writes('2026-12-24', '2026-12-20', bar('2026-12-26')), { s: '2026-12-26', e: '2026-12-26' });
  check('also by the hour', writes('2026-12-24T14:00', '2026-12-24T09:00', bar('2026-12-26')), { s: '2026-12-26T14:00', e: '2026-12-26' });
  check('a view without an end writes none', writes('2026-12-24', '2026-12-28', bar('2026-12-26'), { start: 's' }), { s: '2026-12-26' });
  // Every drag of every bar: never an end before its start.
  for (const [s, e] of [both, ['2026-12-24', '2026-12-26'], ['2026-12-24', null], ['2026-12-24T14:00', '2026-12-24T09:00'], ['2026-12-24', '2026-12-01']]) {
    for (const part of ['bar', 'from', 'to']) {
      for (let by = -8; by <= 8; by++) {
        const to = { s, e, ...writes(s, e, barDragged(barOf(s, e), part, by, s, e)) };
        // Text sorts as time does, and a day alone lasts until its end.
        if (to.e && by !== 0 && `${to.e}${to.e.length > 10 ? '' : 'T99'}` < to.s) check(`${s} to ${e}, ${part} by ${by}: the end stays after the start`, to, 'in order');
      }
    }
  }
  check('to another day: as long as it was', barFrom('2027-01-01', bar('2026-12-24', '2026-12-28')), bar('2027-01-01', '2027-01-05'));
  check('without a start: up to its end', [barFrom('2026-12-24', null, '2026-12-28'), barFrom('2026-12-24', null, '2026-12-01'), barFrom('2026-12-24', null, null)], [bar('2026-12-24', '2026-12-28'), bar('2026-12-24'), bar('2026-12-24')]);
  check('and an end that was before it goes along', [barWrites(two, { e: '2026-12-01' }, null, bar('2026-12-24')), barWrites(two, { e: '2026-12-28T17:00' }, null, bar('2026-12-24', '2026-12-28'))], [{ s: '2026-12-24', e: '2026-12-24' }, { s: '2026-12-24', e: '2026-12-28' }]);

  // The range and its scale.
  const range = rangeOf([bar('2026-12-24', '2027-01-04'), bar('2026-12-20')], '2026-12-30');
  check('from the first day to the last', range, bar('2026-12-20', '2027-01-04'));
  check('today is in it', [rangeOf([], '2026-12-30'), rangeOf([bar('2026-12-20')], '2026-12-30')], [bar('2026-12-30'), bar('2026-12-20', '2026-12-30')]);
  check('the scale that suits', [bar('2026-12-01', '2026-12-03'), bar('2026-12-01', '2026-12-14'), bar('2026-12-01', '2026-12-15'), bar('2026-12-01', '2027-06-01'), bar('2026-12-01', '2027-06-02'), bar('2017-01-01', '2026-12-31')].map(scaleFor), ['day', 'day', 'week', 'week', 'month', 'month']);

  // The days drawn.
  const few = bar('2026-12-24', '2026-12-26');
  const of = (scale, room = 1000, r = few) => {
    const { from, days, width } = axisOf(r, scale, room, 1);
    return [from, days, width];
  };
  check('three days fill the width', of('day'), ['2026-12-22', 7, 1000]);
  check('in whole weeks', of('week'), ['2026-12-21', 14, 1000]);
  check('and in whole months', of('month'), ['2026-12-01', 31, 1000]);
  check('from the day the week starts on', axisOf(few, 'week', 1000, 0).from, '2026-12-20');
  check('where they do not fit, as wide as the scale says', [of('day', 100), of('week', 100), of('month', 100)], [['2026-12-22', 7, 420], ['2026-12-21', 14, 224], ['2026-12-01', 31, 124]]);
  const ten = bar('2017-01-10', '2026-12-10');
  check('ten years in months', of('month', 1000, ten), ['2017-01-01', 3652, 14608]);

  for (const scale of ['day', 'week', 'month']) {
    for (const room of [333, 1000]) {
      const axis = axisOf(bar('2026-08-20', '2026-11-20'), scale, room, 1);
      const ticks = ticksOf(axis, 0, axis.width);
      check(`${scale}, ${room}: the lines stand from end to end, in order`, [ticks[0].from, xOf(axis, ticks.at(-1).to) < axis.width, ticks.every((t, i) => i === 0 || (xOf(axis, t.from) > xOf(axis, ticks[i - 1].from) && ticks[i - 1].to < t.from))], [axis.from, true, true]);
      const some = ticksOf(axis, axis.width / 2, axis.width / 2 + 10);
      check(`${scale}, ${room}: of a part only what is there, the same ones`, [some.length > 0 && some.length <= 3, some.every((s) => ticks.some((t) => t.from === s.from && t.to === s.to))], [true, true]);
      check(`${scale}, ${room}: each day where it stands`, ticks.every((t) => dayAt(axis, xOf(axis, t.from) + 2) === t.from), true);
    }
  }
  // The first and the last day there are: "never" is stored as the last one.
  for (const scale of ['day', 'week', 'month']) {
    const all = axisOf(bar('0000-01-01', '9999-12-31'), scale, 1000, 1);
    check(`${scale}: from the first to the last day there is`, [all.from, all.days], ['0000-01-01', 3652425]);
    check(`${scale}: no wider than a browser draws`, all.width <= 16_000_000, true);
    const ends = [ticksOf(all, 0, 100), ticksOf(all, all.width - 100, all.width)];
    check(`${scale}: lines up to both`, [ends[0][0].from, ends[1].at(-1).to, endX(all, '9999-12-31')], ['0000-01-01', '9999-12-31', all.width]);
  }
  check('a bar that ends never goes no further, and one end of it does', [barDragged(bar('2026-12-01', '9999-12-31'), 'bar', 3), barDragged(bar('2026-12-01', '9999-12-31'), 'from', 3)], [bar('2026-12-01', '9999-12-31'), bar('2026-12-04', '9999-12-31')]);

  const axis = axisOf(few, 'day', 700, 1);
  check('beside the days: the first and the last', [dayAt(axis, -50), dayAt(axis, 9999)], ['2026-12-22', '2026-12-28']);

  if (failed) {
    console.error(`check-timelinebars: ${failed} failed, ${passed} passed`);
    process.exitCode = 1;
  } else console.log(`check-timelinebars: ${passed} checks passed`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
