// Dates for the new frontend (spec 033), on the contract of web/src/format.ts:
// the one module allowed to touch Intl, so every screen words a time the same
// way, in the reader's language. Only what a screen uses is here; the rest of
// web/'s helpers (days, time zones, clocks) come with the screens that need
// them (#1211).

/** The language the page is in: i18n.ts sets <html lang> when it loads one. */
const locale = () => document.documentElement.lang || 'en';

/** "5 minutes ago", "yesterday", then the date: web/'s formatRelative, with
 *  the same thresholds, so a page's last change reads the same in both. */
export function formatRelative(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return '';
  const at = new Date(iso).getTime();
  if (Number.isNaN(at)) return '';
  const secs = Math.round((at - now) / 1000);
  const abs = Math.abs(secs);
  const rtf = new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' });
  if (abs < 45) return rtf.format(0, 'second');
  if (abs < 3600) return rtf.format(Math.round(secs / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(secs / 3600), 'hour');
  if (abs < 7 * 86400) return rtf.format(Math.round(secs / 86400), 'day');
  // Beyond a week the date says more; the year only when it is not this one.
  const sameYear = new Date(at).getFullYear() === new Date(now).getFullYear();
  const style: Intl.DateTimeFormatOptions = sameYear ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' };
  return new Intl.DateTimeFormat(locale(), style).format(at);
}

/** Sorts names in the reader's language (a workspace before another). */
export function compareText(a: string, b: string): number {
  return a.localeCompare(b, locale(), { sensitivity: 'base' });
}

/** A day as a database stores it ("2026-12-12"), worded like a page's date:
 *  "12 Dec", the year only when it is not this one. Anything else is shown
 *  as it is stored. */
export function formatDay(value: string, now = Date.now()): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!m) return value;
  const day = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const sameYear = day.getFullYear() === new Date(now).getFullYear();
  const style: Intl.DateTimeFormatOptions = sameYear ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' };
  return new Intl.DateTimeFormat(locale(), style).format(day);
}

/** A number in the reader's language: 1,234.5 or 1.234,5. */
export function formatNumber(n: number): string {
  return new Intl.NumberFormat(locale()).format(n);
}
