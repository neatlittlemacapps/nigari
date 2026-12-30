// A calendar's rules (spec 036, R2 and R6): which days a month shows, which
// rows stand on each, which of them a full day draws, and what moving a row to
// another day writes. For the new frontend; the calendar of this one keeps its
// own until it goes. check-monthdays.mjs runs it.
//
// A day is text, "2026-12-24", and is counted on UTC's calendar, where every
// day has 24 hours: never through the browser's time zone, or a month in which
// the clocks change would lose a day or show one twice. The time stored behind
// a day is never read, and stays as it is when the day changes.
//
// Pure: no t(), no React.

import { dayOf } from './rowGroups';
import type { PropDef, ViewDef } from './types';

const DAY_MS = 86400000;

/** Midnight of a day. Not Date.UTC, which reads the year 26 as 1926. */
const at = (day: string) => Date.parse(`${day}T00:00:00Z`);
const text = (time: number) => new Date(time).toISOString().slice(0, 10);

/** "2026-12" of "2026-12-24". */
export const monthOf = (day: string) => day.slice(0, 7);

export const addDays = (day: string, by: number) => text(at(day) + by * DAY_MS);

/** How many days later the second one is. */
export const daysBetween = (from: string, to: string) => Math.round((at(to) - at(from)) / DAY_MS);

/** The first day of the month so many further on. */
export function addMonths(day: string, by: number): string {
  const [y, m] = day.split('-').map(Number);
  const months = y * 12 + (m - 1) + by;
  return `${String(Math.floor(months / 12)).padStart(4, '0')}-${String((((months % 12) + 12) % 12) + 1).padStart(2, '0')}-01`;
}

/** The weeks that hold a month, each of seven days: the first and the last
 *  one filled up with the days of the months beside it. `weekStart`: 0 for
 *  Sunday to 6 for Saturday. */
export function monthWeeks(day: string, weekStart: number): string[][] {
  const first = `${monthOf(day)}-01`;
  const next = addMonths(first, 1);
  const weeks: string[][] = [];
  let from = addDays(first, -((new Date(at(first)).getUTCDay() - weekStart + 7) % 7));
  while (from < next) {
    const start = from;
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(start, i)));
    from = addDays(start, 7);
  }
  return weeks;
}

/** What a calendar's rows stand by: the date the view names, or the
 *  database's first one. */
export function calendarProp<P extends Pick<PropDef, 'id' | 'type'>>(view: Pick<ViewDef, 'dateProp'>, schema: readonly P[]): P | undefined {
  const dates = schema.filter((p) => p.type === 'date');
  return dates.find((p) => p.id === view.dateProp) ?? dates[0];
}

/** A stored date's day; null for none, and for one no calendar has: an agent
 *  may store "2026-02-31". */
export function realDay(value: unknown): string | null {
  const day = dayOf(value);
  return day && !Number.isNaN(at(day)) && text(at(day)) === day ? day : null;
}

/** The rows of each day, in the order they are given, and those without. */
export function rowsByDay<R>(rows: readonly R[], valueOf: (row: R) => unknown): { days: ReadonlyMap<string, readonly R[]>; undated: readonly R[] } {
  const days = new Map<string, R[]>();
  const undated: R[] = [];
  for (const row of rows) {
    const day = realDay(valueOf(row));
    if (!day) undated.push(row);
    else if (days.has(day)) days.get(day)!.push(row);
    else days.set(day, [row]);
  }
  return { days, undated };
}

/** Which rows of a day are drawn where `room` lines fit: all of them, or one
 *  fewer than fit, as the last line says how many are left. One of `keep` (in
 *  use, or being named) is among them, in its own place in the order; where
 *  there are more of those than fit, the first of `keep` goes first. */
export function drawnOf<R>(rows: readonly R[], room: number, keyOf: (row: R) => string, keep: readonly string[] = []): readonly R[] {
  if (rows.length <= room) return rows;
  const rank = (r: R) => keep.indexOf(keyOf(r));
  const kept = rows.filter((r) => rank(r) >= 0).sort((a, b) => rank(a) - rank(b)).slice(0, room - 1);
  const others = rows.filter((r) => !kept.includes(r)).slice(0, room - 1 - kept.length);
  return rows.filter((r) => kept.includes(r) || others.includes(r));
}

/** A stored date on another day: the time behind it stays, and one with an
 *  end keeps its length. */
export function dateMovedTo(value: unknown, day: string): unknown {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const { start, end } = value as { start?: unknown; end?: unknown };
    const from = realDay(start);
    const until = realDay(end);
    const moved = { ...value, start: dateMovedTo(start, day) };
    return from && until ? { ...moved, end: dateMovedTo(end, addDays(until, daysBetween(from, day))) } : moved;
  }
  return typeof value === 'string' && dayOf(value) ? day + value.slice(10) : day;
}
