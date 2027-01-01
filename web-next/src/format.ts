// Dates for the new frontend (spec 033), on the contract of web/src/format.ts:
// the one module allowed to touch Intl, so every screen words a time the same
// way, in the reader's language. Only what a screen uses is here; the rest of
// web/'s helpers come with the screens that need them (#1211).

/** The language the page is in: i18n.ts sets <html lang> when it loads one. */
const locale = () => document.documentElement.lang || 'en';

// The account's time zone, 12 or 24-hour clock and first day of the week
// (web/'s setFormatPrefs): empty and undefined follow the browser.
let zone = '';
let hour12: boolean | undefined;
let weekStart: number | undefined;
const WEEK_STARTS: Record<string, number> = { sun: 0, mon: 1, sat: 6 };
export function setFormatPrefs(prefs: { timeZone?: string; clock?: string; weekStart?: string } | undefined): void {
  zone = prefs?.timeZone ?? '';
  hour12 = prefs?.clock === '12' ? true : prefs?.clock === '24' ? false : undefined;
  weekStart = WEEK_STARTS[prefs?.weekStart ?? ''];
}

// Building a formatter costs far more than using one, and a table asks for a
// date in every row: one is kept for each language and style.
const made = new Map<string, Intl.DateTimeFormat>();
function dateFormat(style: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = JSON.stringify([locale(), style]);
  let f = made.get(key);
  if (!f) made.set(key, (f = new Intl.DateTimeFormat(locale(), style)));
  return f;
}

/** A formatter in the reader's zone. The server checks only the shape of a
 *  stored zone, so one this browser does not know falls back to its own. */
function inZone(style: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  if (zone) {
    try {
      return dateFormat({ ...style, timeZone: zone });
    } catch { /* below */ }
  }
  return dateFormat(style);
}

/** Today for the reader, as its midnight on UTC's calendar, where every day
 *  has 24 hours. The day of any other instant as well. */
function today(now: number): number {
  const parts = inZone({ year: 'numeric', month: 'numeric', day: 'numeric', calendar: 'gregory', numberingSystem: 'latn' }).formatToParts(now);
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return Date.UTC(part('year'), part('month') - 1, part('day'));
}

/** Today for the reader as a stored day, "2026-12-23": what a filter such as
 *  "today" is counted from, sent with a database's query. */
export function todayString(now = Date.now()): string {
  return new Date(today(now)).toISOString().slice(0, 10);
}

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
  // Built and worded on UTC's calendar, which has every hour of every day:
  // 02:30 on the night the clocks go forward would otherwise read 03:30.
  const day = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] ?? 0), Number(m[5] ?? 0));
  const style: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', timeZone: 'UTC' };
  if (Number(m[1]) !== new Date(today(now)).getUTCFullYear()) style.year = 'numeric';
  if (m[4]) Object.assign(style, { hour: '2-digit', minute: '2-digit', hour12 });
  return dateFormat(style).format(day);
}

/** A month as a group's key has it ("2026-03"): "March 2026". Anything else
 *  as it is: a stored key need not be a month. */
export function formatMonth(key: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(key);
  if (!m) return key;
  return dateFormat({ month: 'long', year: 'numeric', timeZone: 'UTC' }).format(Date.UTC(Number(m[1]), Number(m[2]) - 1, 1));
}

/** A day over a line of a timeline, "24 Dec", or its month, "Dec 2026": as
 *  short as they go, as the year of a day stands over them all. */
export function formatTick(day: string, month: boolean): string {
  return dateFormat({ month: 'short', timeZone: 'UTC', ...(month ? { year: 'numeric' } : { day: 'numeric' }) }).format(Date.parse(`${day}T00:00:00Z`));
}

/** A stored day as a calendar names it:"24 December", with its weekday
 *  "Thursday 24 December". */
export function formatDate(day: string, weekday = false): string {
  return dateFormat({ day: 'numeric', month: 'long', timeZone: 'UTC', ...(weekday && { weekday: 'long' }) }).format(Date.parse(`${day}T00:00:00Z`));
}

/** The day a week starts on, 0 for Sunday to 6 for Saturday: the account's, or
 *  the language's, as web/ has it (web/src/format.ts, firstWeekday). */
export function firstWeekday(): number {
  if (weekStart !== undefined) return weekStart;
  try {
    const loc = new Intl.Locale(locale()) as Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } };
    const info = loc.getWeekInfo?.() ?? loc.weekInfo;
    if (info?.firstDay) return info.firstDay % 7;
  } catch {
    /* below */
  }
  // A browser that does not know (Firefox until recently): web/'s fallback,
  // for the languages of the interface.
  return /^(en|es)/.test(locale()) ? 0 : 1;
}

/** The seven weekdays from there: "Mon", and in full for who listens. */
export function weekdayNames(): { short: string; long: string }[] {
  // 1 February 2026 was a Sunday.
  const days = Array.from({ length: 7 }, (_, i) => Date.UTC(2026, 1, 1 + ((firstWeekday() + i) % 7)));
  return days.map((d) => ({ short: dateFormat({ weekday: 'short', timeZone: 'UTC' }).format(d), long: dateFormat({ weekday: 'long', timeZone: 'UTC' }).format(d) }));
}

/** Whole days from today to a stored day; negative when it has passed, null
 *  when it is no day. */
export function daysUntil(value: string, now = Date.now()): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!m) return null;
  return (Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) - today(now)) / 86400000;
}

/** A relative day as a filter stores it ("today-7d", "tomorrow", "today+1M"),
 *  in words: "7 days ago", "tomorrow", "in 1 month". Null for a day counted
 *  from yesterday or tomorrow in weeks or longer, which no language has a
 *  word for, and for anything else. The grammar is resolveSmartDate's
 *  (web/src/format.ts). */
export function formatRelativeDay(value: string): string | null {
  const m = /^(today|yesterday|tomorrow)(?:([+-]\d+)([dwmy])?)?$/.exec(value.toLowerCase().replace(/ /g, ''));
  if (!m) return null;
  const from = m[1] === 'yesterday' ? -1 : m[1] === 'tomorrow' ? 1 : 0;
  const unit = m[3] ?? 'd';
  const n = Number(m[2] ?? 0);
  if (unit !== 'd') {
    if (from !== 0) return null;
    return new Intl.RelativeTimeFormat(locale()).format(n, unit === 'w' ? 'week' : unit === 'm' ? 'month' : 'year');
  }
  // "yesterday" for one day; "7 days ago" and never "the day before
  // yesterday", which some languages have a word for and others do not.
  const days = from + n;
  return new Intl.RelativeTimeFormat(locale(), { numeric: Math.abs(days) <= 1 ? 'auto' : 'always' }).format(days, 'day');
}

/** The first letter a capital, for a word that stands alone in a list. */
export function sentenceCase(text: string): string {
  return text.charAt(0).toLocaleUpperCase(locale()) + text.slice(1);
}

/** An instant in the reader's own time zone: "12 Dec 2026, 09:30". */
export function formatMoment(iso: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  return inZone({ day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12 }).format(at);
}

/** An instant's day in the reader's zone, as a list is divided into days:
 *  "Today", "Yesterday", "28 December", the year only when it is not this
 *  one. And its time of day, "11:48". */
export function formatDayAndTime(iso: string, now = Date.now()): { day: string; time: string } {
  const at = new Date(iso).getTime();
  if (Number.isNaN(at)) return { day: '', time: '' };
  const midnight = today(at);
  const ago = (today(now) - midnight) / 86400000;
  const sameYear = new Date(midnight).getUTCFullYear() === new Date(today(now)).getUTCFullYear();
  const day =
    ago === 0 || ago === 1
      ? sentenceCase(new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' }).format(-ago, 'day'))
      : dateFormat({ day: 'numeric', month: 'long', timeZone: 'UTC', ...(!sameYear && { year: 'numeric' }) }).format(midnight);
  return { day, time: inZone({ hour: '2-digit', minute: '2-digit', hour12 }).format(at) };
}

/** A number in the reader's language: 1,234.5 or 1.234,5. Six decimals, as
 *  web/ rounds a computed value: enough for a price, without 13.000000001.
 *  A chart's have two, as an average there is read at a glance. */
export function formatNumber(n: number, decimals = 6): string {
  return new Intl.NumberFormat(locale(), { maximumFractionDigits: decimals }).format(n);
}
