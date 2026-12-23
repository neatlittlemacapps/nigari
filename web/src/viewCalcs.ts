// The figure under a table's column (spec 035, FR-004, research R3): which
// calculations there are, which property types each fits, and what each comes
// to over the rows a table or one of its groups shows. Pure, so both frontends
// and the check share it. The server keeps a view's stored choice (calcs) to
// the same two tables (server/viewcalcs.go); scripts/check-view-calcs.mjs
// fails when they differ.

import { dayOf } from './rowGroups';
import type { PropType } from './types';

/** Every calculation, in the order a menu lists them. */
export const VIEW_CALCS = [
  'none', 'count', 'filled', 'empty', 'percent_filled',
  'sum', 'avg', 'min', 'max',
  'earliest', 'latest',
] as const;

export type ViewCalc = (typeof VIEW_CALCS)[number];

const NUMERIC: readonly PropType[] = ['number', 'formula', 'rollup'];

/** The types a calculation needs; one that is not here fits every type. */
export const VIEW_CALC_TYPES: Partial<Record<ViewCalc, readonly PropType[]>> = {
  sum: NUMERIC,
  avg: NUMERIC,
  min: NUMERIC,
  max: NUMERIC,
  earliest: ['date'],
  latest: ['date'],
};

/** The calculations a column of this type can show. */
export const calcsFor = (type: PropType): ViewCalc[] =>
  VIEW_CALCS.filter((c) => VIEW_CALC_TYPES[c]?.includes(type) ?? true);

/** What a column shows when nobody has chosen. */
export const defaultCalc = (type: PropType): ViewCalc => (NUMERIC.includes(type) ? 'sum' : 'filled');

/** A figure and the calculation it came from. A day ("2026-03-14") for
 *  earliest and latest, a number for the rest; the caller formats both. */
export type ColumnFigure =
  | { calc: 'earliest' | 'latest'; value: string }
  | { calc: Exclude<ViewCalc, 'none' | 'earliest' | 'latest'>; value: number };

/** The same meaning of "filled" the table has always counted with: an
 *  unticked checkbox and an empty list are not filled. */
const isFilled = (v: unknown): boolean =>
  Array.isArray(v) ? v.length > 0 : v !== undefined && v !== '' && v !== null && v !== false;

/** Six decimals, so 0.1 + 0.2 reads as 0.3. */
const round = (n: number) => Math.round(n * 1e6) / 1e6;

/** A whole percentage, but 100 only when all are and 0 only when none is: a
 *  column with 4 of 1000 missing is not complete. */
const percent = (n: number, of: number) =>
  n === 0 || n === of ? (n / of) * 100 : Math.min(99, Math.max(1, Math.round((n / of) * 100)));

/** The figure over one column's values. chosen is the view's stored entry; one
 *  that is missing or no longer fits the type (the property was changed since)
 *  counts as the default. Null when there is nothing to show: none chosen, no
 *  number or date among the values, or a default count of zero. */
export function columnFigure(values: readonly unknown[], type: PropType, chosen?: string): ColumnFigure | null {
  const picked = calcsFor(type).find((c) => c === chosen);
  const calc = picked ?? defaultCalc(type);
  switch (calc) {
    case 'none':
      return null;
    case 'count':
      return { calc, value: values.length };
    case 'filled': {
      const n = values.filter(isFilled).length;
      // Unasked, a column of empty cells shows nothing rather than a zero.
      return n || picked ? { calc, value: n } : null;
    }
    case 'empty':
      return { calc, value: values.filter((v) => !isFilled(v)).length };
    case 'percent_filled':
      return values.length ? { calc, value: percent(values.filter(isFilled).length, values.length) } : null;
    case 'earliest':
    case 'latest': {
      // A range counts from its start to its end.
      const days = values.flatMap((v) => {
        const end = calc === 'latest' && v && typeof v === 'object' ? dayOf((v as { end?: unknown }).end) : null;
        return end ?? dayOf(v) ?? [];
      });
      if (!days.length) return null;
      return { calc, value: days.reduce((a, b) => ((calc === 'earliest' ? b < a : b > a) ? b : a)) };
    }
  }
  const numbers = values.filter((v) => v != null && v !== '').map(Number).filter((n) => !Number.isNaN(n));
  if (!numbers.length) return null;
  // reduce, not Math.min(...numbers): a spread of many thousand rows can
  // overflow the stack.
  const sum = numbers.reduce((a, b) => a + b, 0);
  switch (calc) {
    case 'sum':
      return { calc, value: round(sum) };
    case 'avg':
      return { calc, value: round(sum / numbers.length) };
    case 'min':
      return { calc, value: round(numbers.reduce((a, b) => Math.min(a, b))) };
    case 'max':
      return { calc, value: round(numbers.reduce((a, b) => Math.max(a, b))) };
  }
}
