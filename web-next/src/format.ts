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

/** A day as a database stores it ("2026-12-12", or with a time,
 *  "2026-12-12T09:30"), worded like a page's date: "12 Dec", the year only
 *  when it is not this one, the time when it has one. Never through a time
 *  zone: a deadline on the 12th is the 12th everywhere (web/src/format.ts).
 *  Anything else is shown as it is stored. */
export function formatDay(value: string, now = Date.now()): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(value);
  if (!m) return value;
  const day = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] ?? 0), Number(m[5] ?? 0));
  const style: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' };
  if (day.getFullYear() !== new Date(now).getFullYear()) style.year = 'numeric';
  if (m[4]) Object.assign(style, { hour: '2-digit', minute: '2-digit' });
  return new Intl.DateTimeFormat(locale(), style).format(day);
}

/** Whole days from today to a stored day; negative when it has passed, null
 *  when it is no day. */
export function daysUntil(value: string, now = Date.now()): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!m) return null;
  const today = new Date(now);
  // Midnights on UTC's calendar, where every day has 24 hours.
  return (Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) - Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) / 86400000;
}

/** An instant in the reader's own time zone: "12 Dec 2026, 09:30". */
export function formatMoment(iso: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  return new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(at);
}

/** A number in the reader's language: 1,234.5 or 1.234,5. Six decimals, as
 *  web/ rounds a computed value: enough for a price, without 13.000000001. */
export function formatNumber(n: number): string {
  return new Intl.NumberFormat(locale(), { maximumFractionDigits: 6 }).format(n);
}
