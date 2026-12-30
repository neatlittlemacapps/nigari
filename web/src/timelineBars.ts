// A timeline's rules (spec 036, R2, R4 and R6): the bar of a row, the days that
// are drawn and how wide, and what a drag of a bar or of one of its ends
// writes. For the new frontend; the timeline of this one keeps its own until it
// goes. check-timelinebars.mjs runs it.
//
// Days are text and are counted as in monthDays.ts, never through the
// browser's time zone.
//
// Pure: no t(), no React.

import { addDays as daysOn, addMonths, calendarProp, dateMovedTo, daysBetween, monthOf, realDay } from './monthDays';
import type { TimelineScale } from './timelineScale';
import type { PropDef, ViewDef } from './types';

// Years have four digits: a row that ends "never", on 9999-12-31, is on the
// last day there is, and one more would be no day at all.
const FIRST = '0000-01-01';
const LAST = '9999-12-31';
/** So many days on; no further than the days go. */
export function addDays(day: string, by: number): string {
  if (by > 0 && daysBetween(day, LAST) <= by) return LAST;
  if (by < 0 && daysBetween(FIRST, day) <= -by) return FIRST;
  return daysOn(day, by);
}
const monthEnd = (day: string) => (monthOf(day) === monthOf(LAST) ? LAST : daysOn(addMonths(day, 1), -1));

/** The first and the last day of a bar, both in it. */
export type Bar = { from: string; to: string };
/** What of a bar is dragged: all of it, or one end. */
export type BarPart = 'bar' | 'from' | 'to';

/** The dates a timeline's bars go by. The end is a second date, or none. */
export function timelineProps<P extends Pick<PropDef, 'id' | 'type'>>(view: Pick<ViewDef, 'dateProp' | 'endDateProp'>, schema: readonly P[]): { start?: P; end?: P } {
  const start = calendarProp(view, schema);
  const end = schema.find((p) => p.id === view.endDateProp && p.type === 'date' && p !== start);
  return { start, end };
}

const timeOf = (value: unknown) => (typeof value === 'string' && value.length > 10 ? value.slice(10) : '');
/** On one day, an end whose time is before the start's. */
const clash = (start: unknown, end: unknown) => !!timeOf(start) && !!timeOf(end) && timeOf(end) < timeOf(start);

/** The day of a stored end; null for none, and for one before the start. */
function endOf(start: unknown, end: unknown): string | null {
  const from = realDay(start);
  const to = realDay(end);
  return !from || !to || to < from || (to === from && clash(start, end)) ? null : to;
}

/** A row's bar: one day without an end, or with one before its start. Null: a
 *  row without a start is on no day. */
export function barOf(start: unknown, end?: unknown): Bar | null {
  const from = realDay(start);
  if (!from) return null;
  // A date that holds its own end, as an import may write.
  const own = start && typeof start === 'object' ? (start as { end?: unknown }).end : undefined;
  return { from, to: endOf(start, end) ?? endOf(from, own) ?? from };
}

/** Where a drag of so many days takes a bar. An end stops at the other one:
 *  on its day, or beside it where the times of that day would be the wrong way
 *  round. */
export function barDragged(bar: Bar, part: BarPart, by: number, start: unknown, end: unknown): Bar {
  if (part === 'bar') {
    const next = { from: addDays(bar.from, by), to: addDays(bar.to, by) };
    // At the end of all dates it stays, or it would come out shorter.
    return daysBetween(next.from, next.to) === daysBetween(bar.from, bar.to) ? next : bar;
  }
  const least = clash(start, end) ? 1 : 0;
  if (part === 'from') {
    const last = addDays(bar.to, -least);
    const from = addDays(bar.from, by);
    return { ...bar, from: from > last ? last : from };
  }
  const first = addDays(bar.from, least);
  const to = addDays(bar.to, by);
  return { ...bar, to: to < first ? first : to };
}

/** The dates to store for a row whose bar went from `bar` to `next`, in one
 *  change: only what is another day, each with the time it had. `ids`: the two
 *  dates of the view. `bar` null: a row that had none. */
export function barWrites(ids: { start: string; end?: string }, props: Readonly<Record<string, unknown>>, bar: Bar | null, next: Bar): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const start = props[ids.start];
  if (bar?.from !== next.from) out[ids.start] = dateMovedTo(start, next.from);
  if (!ids.end) return out;
  const end = props[ids.end];
  const was = bar ? endOf(start, end) : null;
  if (was === next.to) return out;
  // One stored before its start was drawn on the start's day: it goes there,
  // without the time that was before it.
  if (was) out[ids.end] = dateMovedTo(end, next.to);
  else if (realDay(end) || next.to !== next.from) out[ids.end] = next.to;
  return out;
}

/** The same bar from another day on. For a row without a start, the day alone,
 *  up to its end if it has one after it. */
export function barFrom(day: string, bar: Bar | null, end: unknown): Bar {
  if (bar) return { from: day, to: addDays(day, daysBetween(bar.from, bar.to)) };
  const to = realDay(end);
  return { from: day, to: to && to > day ? to : day };
}

// ---- The days ----

/** Pixels a day has at least. */
const DAY_WIDTH: Record<TimelineScale, number> = { day: 60, week: 16, month: 4 };
/** Pixels of all days together, at most: Firefox draws nothing past 17.9
 *  million, which one row dated in the year 26 reaches by day. */
const WIDEST = 16_000_000;
/** Free days at both ends: room to drag to. */
const BESIDE = 2;

/** The first and the last day of these bars and today; reading them all once is
 *  what a timeline costs, so it is a plain loop. */
export function rangeOf(bars: Iterable<Bar>, today: string): Bar {
  let from = today;
  let to = today;
  for (const bar of bars) {
    if (bar.from < from) from = bar.from;
    if (bar.to > to) to = bar.to;
  }
  return { from, to };
}

/** The scale of a view that names none: days for two weeks, weeks for half a
 *  year, months for more. */
export function scaleFor(range: Bar): TimelineScale {
  const days = daysBetween(range.from, range.to) + 1;
  return days <= 14 ? 'day' : days <= 183 ? 'week' : 'month';
}

export type Axis = { scale: TimelineScale; from: string; days: number; dayWidth: number; width: number };

/** The days a timeline draws in `room` pixels: whole weeks or months, each day
 *  as wide as the scale says, or wider until they fill the room. */
export function axisOf(range: Bar, scale: TimelineScale, room: number, weekStart: number): Axis {
  let from = addDays(range.from, -BESIDE);
  let to = addDays(range.to, BESIDE);
  if (scale === 'week') {
    from = weekOf(from, weekStart);
    to = addDays(weekOf(to, weekStart), 6);
  } else if (scale === 'month') {
    from = `${monthOf(from)}-01`;
    to = monthEnd(to);
  }
  const days = daysBetween(from, to) + 1;
  const dayWidth = Math.min(Math.max(DAY_WIDTH[scale], room / days), WIDEST / days);
  return { scale, from, days, dayWidth, width: Math.round(days * dayWidth) };
}

const weekOf = (day: string, weekStart: number) => addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() - weekStart + 7) % 7));

/** Where a day begins, in pixels. */
export const xOf = (axis: Axis, day: string): number => Math.round(daysBetween(axis.from, day) * axis.dayWidth);
/** Where it ends. */
export const endX = (axis: Axis, day: string): number => Math.round((daysBetween(axis.from, day) + 1) * axis.dayWidth);
/** The day at a place; the first or the last one beside them. */
export const dayAt = (axis: Axis, x: number): string => addDays(axis.from, Math.min(axis.days - 1, Math.max(0, Math.floor(x / axis.dayWidth))));

/** The days a line and a word stand at, of those between two places: each day,
 *  week or month. `to`: its last day. */
export function ticksOf(axis: Axis, left: number, right: number): Bar[] {
  const last = dayAt(axis, right);
  const out: Bar[] = [];
  let from = dayAt(axis, left);
  if (axis.scale === 'week') from = addDays(from, -(daysBetween(axis.from, from) % 7));
  else if (axis.scale === 'month') from = `${monthOf(from)}-01`;
  for (;;) {
    const to = axis.scale === 'month' ? monthEnd(from) : addDays(from, axis.scale === 'week' ? 6 : 0);
    out.push({ from, to });
    if (to >= last) break;
    from = addDays(to, 1);
  }
  return out;
}
