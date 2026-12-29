import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode, type RefObject, type SyntheticEvent } from 'react';
import { cva } from 'class-variance-authority';
import { scrollParent } from '../../../web/src/dragScroll';
import { addDays, addMonths, drawnOf, monthOf, monthWeeks } from '../../../web/src/monthDays';
import { Button } from './Button';
import { Carried, type Follow } from './Carried';
import { inkClass, inkFillClass, tintClass, type Hue } from './hues';
import { dragFrom, letHold } from './tableDrag';
import { useOver } from './useOver';
import { EditorPanel, LineEditor } from './ValueEditor';

// The calendar of a database (spec 036, T030 to T032; mockups Calendar and
// PhoneCalendar): a month of days with the rows of each. On a phone a day is
// too narrow for a name, so it shows marks, and the rows of the chosen day are
// listed below. Which row stands on which day, and what each says, is the
// caller's; the calendar owns the layout, the keyboard, the drag and what of a
// full day is drawn (web/src/monthDays.ts has the rules).
//
// Owns its look: no className or style from where it is used. Every string is
// the caller's, already translated.

export type CalendarRow = {
  name: string;
  href: string;
  icon?: ReactNode;
  /** Its colour, by what it stands for: said in `about` too. */
  hue?: Hue;
  /** What a day has no room for, in words: "Status: Doing, #desk". */
  about?: string;
  /** The same, drawn under its name where the rows are listed. */
  line?: ReactNode;
};

export type CalendarWords = {
  /** "December 2026", by a day in it. */
  month: (day: string) => string;
  /** From the day the week starts on. */
  weekdays: readonly { short: string; long: string }[];
  previous: string;
  next: string;
  today: string;
  /** "24". */
  number: (day: string) => string;
  /** "Thursday 24 December". */
  day: (day: string) => string;
  /** "24 December, 5 rows". */
  marks: (day: string, rows: number) => string;
  /** "New on 24 December". */
  add: (day: string) => string;
  /** "3 more", and for who listens "3 more on 24 December". */
  more: (n: number, day: string) => { text: string; label: string };
  /** The end of a long list. */
  showMore: string;
  /** Under a day without rows, on a phone. */
  none: string;
  done: string;
};

export type CalendarProps<R> = {
  label: string;
  /** Its month is drawn; on a phone it is the chosen one. */
  day: string;
  onDay: (day: string) => void;
  today: string;
  /** 0 for Sunday to 6 for Saturday. */
  weekStart: number;
  words: CalendarWords;
  /** Of a day, in order. */
  rows: (day: string) => readonly R[];
  rowKey: (row: R) => string;
  row: (row: R) => CalendarRow;
  /** Those that stand on no day: "3 without a date", which lists them. */
  undated?: { rows: readonly R[]; text: string; title: string };
  onOpen?: (row: R, e: MouseEvent<HTMLAnchorElement>) => void;
  menu?: { label: (row: R) => string; open: (row: R, anchor: HTMLElement) => void };
  /** The row whose name is a field: a new one, or Rename. */
  naming?: { row: string; label: string; value: string; onSave: (name: string) => void; onClose: () => void };
  /** The row whose page is open beside it. */
  current?: string;
  /** + on a day. */
  add?: (day: string) => void;
  /** Lets a row be dragged to another day, by a finger once it has held it,
   *  and moved with Ctrl/⌘+Shift and an arrow. Absent for who may only read. */
  move?: (row: R, day: string) => void;
  /** Said under the heading: there are no rows. */
  empty?: string;
  /** On a phone. */
  finger?: boolean;
};

/** Pixels: a day's number and three lines (a table's height is a number, as
 *  the board's widths). */
const DAY_HEIGHT = 112;
const ROOM = 3;
const DOTS = 3;
/** How many rows a list draws before "Show more". */
const LISTED = 50;

const glyph = cva('', { variants: { small: { true: 'size-button-icon-size-sm', false: 'size-button-icon-size-md' } } });
const Glyph = ({ d, small = false }: { d: string; small?: boolean }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={glyph({ small })}>
    <path d={d} />
  </svg>
);
const PLUS = 'M12 5v14M5 12h14';
const Dots = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="size-button-icon-size-md text-text-muted">
    <circle cx="5" cy="12" r="2" />
    <circle cx="12" cy="12" r="2" />
    <circle cx="19" cy="12" r="2" />
  </svg>
);
const isMenuKey = (e: KeyboardEvent) => e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey);
/** By how many days an arrow goes. */
const BY: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

export function Calendar<R>(props: CalendarProps<R>) {
  const { day, onDay, today, words, rows, rowKey, row, undated, onOpen, menu, empty, finger = false } = props;
  const weeks = useMemo(() => monthWeeks(day, props.weekStart), [day, props.weekStart]);
  // A list that is open: a day's, or those without one.
  const [list, setList] = useState<{ day?: string } | null>(null);
  const from = useRef<HTMLElement | null>(null);
  const after = useRef<(() => void) | null>(null);
  const open = (at: HTMLElement, day?: string) => {
    from.current = at;
    setList({ day });
  };
  const listed = list && (list.day === undefined ? undated?.rows ?? [] : rows(list.day));
  /** A month on: its first day, or today where that is in it. */
  const turn = (by: -1 | 1) => {
    const to = addMonths(day, by);
    onDay(monthOf(to) === monthOf(today) ? today : to);
  };
  const size = finger ? 'finger' : 'sm';
  const arrows = (
    // Whole in a narrow column of a document, where they were pressed flat.
    <span className="flex shrink-0 gap-100">
      <Button emphasis="low" size={size} icon={<Glyph d="M15 18l-6-6 6-6" />} label={words.previous} onClick={() => turn(-1)} />
      <Button emphasis="low" size={size} icon={<Glyph d="M9 6l6 6-6 6" />} label={words.next} onClick={() => turn(1)} />
    </span>
  );
  const back = (
    <Button size={size} onClick={() => onDay(today)}>
      {words.today}
    </Button>
  );
  const rest = undated && undated.rows.length > 0 && (
    // Under the month its edge is the page's, so it has one.
    <Button emphasis={finger ? undefined : 'low'} size={size} aria-haspopup="dialog" aria-expanded={!!list && list.day === undefined} onClick={(e) => open(e.currentTarget)}>
      {undated.text}
      <Glyph d="M6 9l6 6 6-6" small />
    </Button>
  );
  return (
    <div className="flex min-w-0 flex-col gap-200">
      <div className="flex min-w-0 flex-wrap items-center gap-100">
        <h2 aria-live="polite" className={title({ finger })}>
          {words.month(day)}
        </h2>
        {finger ? (
          <>
            {back}
            {arrows}
          </>
        ) : (
          <>
            {arrows}
            {back}
            {rest && <span className="ml-auto flex">{rest}</span>}
          </>
        )}
      </div>
      {empty && <p className="m-0 text-sm text-text-muted">{empty}</p>}
      {finger ? <Phone {...props} weeks={weeks} rest={rest} /> : <Month {...props} weeks={weeks} onMore={open} />}
      <EditorPanel
        open={!!listed?.length}
        onClose={() => setList(null)}
        onClosed={() => {
          after.current?.();
          after.current = null;
        }}
        from={from}
        sheet={finger}
        label={list?.day === undefined ? undated?.title ?? '' : words.day(list.day)}
        doneLabel={words.done}
        head={{}}
      >
        {listed && (
          <RowList
            rows={listed}
            rowKey={rowKey}
            row={row}
            finger={finger}
            showMore={words.showMore}
            onOpen={(r, e) => {
              onOpen?.(r, e);
              // Opened beside the calendar: the list has done its work.
              if (e.defaultPrevented) setList(null);
            }}
            menu={
              menu && {
                label: menu.label,
                // The list goes first: a menu beside it would close it, and
                // stand at a row that is no longer there.
                open: (r) => {
                  after.current = () => from.current && menu.open(r, from.current);
                  setList(null);
                },
              }
            }
          />
        )}
      </EditorPanel>
    </div>
  );
}

const title = cva('m-0 min-w-0 truncate font-button', { variants: { finger: { true: 'mr-auto text-lg', false: 'pr-100 text-lg' } } });

// ---- A row on its way ----

type Taken = { row: string; from: string; state: 'held' | 'carried' };

/** The gesture, the same from a day and from a phone's list: the row marked
 *  `data-row`, from the day `data-on`, to one marked `data-day`. */
function useCarry<R>({ rows, rowKey, move, finger, onMoved }: CalendarProps<R> & { onMoved?: (row: string, day: string) => void }) {
  const root = useRef<HTMLDivElement>(null);
  const [taken, setTaken] = useState<Taken | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const size = useRef({ width: 0, x: 0, y: 0 });
  const follow: Follow = useRef(null);
  const find = (day: string, key: string) => rows(day).find((r) => rowKey(r) === key);
  // Read by the drag, which outlives the render it began in.
  const latest = useRef({ move, find, onMoved });
  latest.current = { move, find, onMoved };
  const lets = !!move;
  useEffect(() => (lets && root.current ? letHold(root.current) : undefined), [lets]);
  const dayAt = (x: number, y: number): string | null => {
    const seen = scrollParent(root.current!)?.getBoundingClientRect();
    if (seen && (y < seen.top || y > seen.bottom)) return null;
    const cell = [...root.current!.querySelectorAll<HTMLElement>('[data-day]')].find((el) => {
      const b = el.getBoundingClientRect();
      return x >= b.left && x < b.right && y >= b.top && y < b.bottom;
    });
    return cell?.dataset.day ?? null;
  };
  const onPointerDown = (e: PointerEvent<HTMLElement>) => {
    const target = e.target as HTMLElement;
    const el = target.closest<HTMLElement>('[data-row]');
    if (!move || !el || !root.current?.contains(el) || target.closest('button, input')) return;
    const { row, on: day } = el.dataset as { row: string; on: string };
    const box = el.getBoundingClientRect();
    const [dx, dy] = [e.clientX - box.left, e.clientY - box.top];
    let to: string | null = null;
    dragFrom(e.nativeEvent, root.current, {
      axis: 'y',
      held: (on) => setTaken(on ? { row, from: day, state: 'held' } : null),
      start: () => {
        // A phone's line is wide: its copy leaves the days in sight.
        const width = finger ? Math.min(box.width, WIDEST) : box.width;
        Object.assign(size.current, { width, x: box.left, y: box.top });
        setTaken({ row, from: day, state: 'carried' });
      },
      move: (x, y) => {
        Object.assign(size.current, { x: x - Math.min(dx, size.current.width), y: y - dy });
        follow.current?.(size.current.x, size.current.y);
        const under = dayAt(x, y);
        to = under === day ? null : under;
        setOver(to);
      },
      end: (dropped) => {
        setTaken(null);
        setOver(null);
        const { find, move, onMoved } = latest.current;
        const r = find(day, row);
        if (!dropped || to === null || r === undefined) return;
        move?.(r, to);
        onMoved?.(row, to);
      },
    });
  };
  const carried = taken?.state === 'carried' ? find(taken.from, taken.row) : undefined;
  return { root, taken, over, onPointerDown, carried: carried !== undefined ? { row: carried, size: size.current, follow } : null };
}
const WIDEST = 200;

// ---- A month's days, wide ----

type Stop = { kind: 'row' | 'add' | 'more'; day: string; row?: string };
const stopId = (s: Stop) => JSON.stringify([s.kind, s.day, s.row ?? null]);

function Month<R>(props: CalendarProps<R> & { weeks: string[][]; onMore: (at: HTMLElement, day: string) => void }) {
  const { label, day: shown, onDay, today, weeks, words, rows, rowKey, row, onOpen, menu, naming, current, add, move, onMore } = props;
  const days = useMemo(() => weeks.flat(), [weeks]);
  const [saved, setSaved] = useState<Stop | null>(null);
  // Where the row in use stood, for the one that takes its place.
  const lastIndex = useRef(0);
  const indexOf = (day: string, key?: string) => rows(day).findIndex((r) => rowKey(r) === key);

  const landing = (day: string, index = 0): Stop | null => {
    const here = days.includes(day) ? rows(day) : [];
    if (here.length) return { kind: 'row', day, row: rowKey(here[Math.min(index, here.length - 1)]) };
    return add && days.includes(day) ? { kind: 'add', day } : null;
  };
  const first = (): Stop | null => {
    const inMonth = days.filter((d) => monthOf(d) === monthOf(shown));
    const full = inMonth.find((d) => rows(d).length);
    return (inMonth.includes(today) && landing(today)) || (full && landing(full)) || landing(inMonth[0]);
  };
  const stands = (s: Stop) => days.includes(s.day) && (s.kind === 'add' ? !!add : s.kind === 'row' ? indexOf(s.day, s.row) >= 0 : rows(s.day).length > ROOM);
  /** The stop in the tab order: where the focus was, its row on the day it was
   *  moved to, or what took its place. */
  const settle = (): Stop | null => {
    if (!saved) return first();
    if (stands(saved)) return saved;
    const elsewhere = saved.row !== undefined && days.find((d) => indexOf(d, saved.row) >= 0);
    return elsewhere ? { ...saved, day: elsewhere } : landing(saved.day, lastIndex.current) ?? first();
  };
  const at = settle();
  const atId = at && stopId(at);
  // The one being named first: without its field, what is typed goes nowhere.
  const keep = [naming?.row, at?.row, current].filter((k): k is string => k !== undefined);
  const drawn = (day: string) => drawnOf(rows(day), ROOM, rowKey, keep);
  /** What stands under one another on a day. */
  const down = (day: string): Stop[] => {
    const some = drawn(day);
    return [...(add ? [{ kind: 'add', day } as Stop] : []), ...some.map((r): Stop => ({ kind: 'row', day, row: rowKey(r) })), ...(some.length < rows(day).length ? [{ kind: 'more', day } as Stop] : [])];
  };

  const carry = useCarry({ ...props, onMoved: (row, day) => go({ kind: 'row', day, row }) });
  const { root, taken, over } = carry;
  const find = (s: Stop | null) => (s && root.current?.querySelector<HTMLElement>(`[data-stop="${CSS.escape(stopId(s))}"]`)) || null;
  const wanted = useRef(false);
  const held = useRef<HTMLElement | null>(null);
  const go = (to: Stop) => {
    wanted.current = true;
    setSaved(to);
  };
  // A month without rows has nothing to stop at for who may only read: the
  // table itself is, or Page Down would be a way in and none out.
  const table = useRef<HTMLTableElement>(null);
  const focusAt = (options?: FocusOptions) => (find(at) ?? table.current)?.focus(options);
  useLayoutEffect(() => {
    if (wanted.current) {
      wanted.current = false;
      focusAt();
    } else if (held.current && !held.current.isConnected) {
      // Drawing took the focus: its row moved or is gone. It goes back there,
      // or to what took its place, and nothing scrolls.
      held.current = null;
      if (document.activeElement === document.body) focusAt({ preventScroll: true });
    }
    if (saved && at && !stands(saved)) setSaved(at);
    if (at?.kind === 'row') lastIndex.current = Math.max(0, indexOf(at.day, at.row));
  });

  const stopOf = (target: Element): Stop | null => {
    const el = target.closest<HTMLElement>('[data-stop]');
    if (!el || !root.current?.contains(el)) return null;
    const [kind, day, row] = JSON.parse(el.dataset.stop!) as [Stop['kind'], string, string | null];
    return { kind, day, row: row ?? undefined };
  };

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const from = stopOf(e.target as Element) ?? (e.target === table.current ? ({ kind: 'row', day: shown } as Stop) : null);
    // In a name's field the keys are the field's.
    if (!from || e.defaultPrevented || e.nativeEvent.isComposing || e.altKey || (e.target as Element).closest('input')) return;
    const mod = e.ctrlKey || e.metaKey;
    const by = BY[e.key];
    if (e.shiftKey) {
      const r = from.kind === 'row' ? rows(from.day)[indexOf(from.day, from.row)] : undefined;
      if (!move || !mod || !by || r === undefined) return;
      e.preventDefault();
      const to = addDays(from.day, by);
      go({ kind: 'row', day: to, row: from.row });
      move(r, to);
      if (!days.includes(to)) onDay(to);
      return;
    }
    if (mod) return;
    const i = days.indexOf(from.day);
    let to: Stop | null | undefined;
    if (e.key === 'PageUp' || e.key === 'PageDown') {
      // The same day of the month beside it, or its last.
      const month = addMonths(shown, e.key === 'PageUp' ? -1 : 1);
      const last = addDays(addMonths(month, 1), -1);
      const same = month.slice(0, 8) + from.day.slice(8);
      const day = same > last ? last : same;
      e.preventDefault();
      go({ kind: add ? 'add' : 'row', day });
      onDay(day);
      return;
    }
    if (e.key === 'Home' || e.key === 'End') {
      const week = days.slice(i - (i % 7), i - (i % 7) + 7);
      if (e.key === 'End') week.reverse();
      to = week.map((d) => landing(d)).find((s) => s);
    } else if (by === -1 || by === 1) {
      const index = Math.max(0, drawn(from.day).findIndex((r) => rowKey(r) === from.row));
      for (let d = i + by; !to && days[d]; d += by) to = from.kind === 'add' && add ? { kind: 'add', day: days[d] } : landing(days[d], index);
    } else if (by) {
      const step = by < 0 ? -1 : 1;
      const stops = down(from.day);
      to = stops[stops.findIndex((s) => stopId(s) === stopId(from)) + step];
      // Over the day's end: the same weekday, a week on.
      for (let d = i + by; !to && days[d]; d += by) to = down(days[d])[step < 0 ? down(days[d]).length - 1 : 0];
    } else return;
    e.preventDefault();
    if (to) go(to);
  };

  return (
    <div ref={root} className="min-w-0">
      <table
        ref={table}
        aria-label={label}
        tabIndex={at ? undefined : 0}
        className="w-full table-fixed border-collapse focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus"
        onKeyDown={onKeyDown}
        onPointerDown={carry.onPointerDown}
        onFocus={(e) => {
          held.current = e.target as HTMLElement;
          const stop = stopOf(e.target);
          if (stop && stopId(stop) !== atId) setSaved(stop);
        }}
        onBlur={(e) => {
          // Taken off the screen it is not left: see the effect above.
          if (e.relatedTarget || e.target.isConnected) held.current = null;
        }}
      >
        <thead>
          <tr>
            {words.weekdays.map((w) => (
              <th key={w.long} scope="col" abbr={w.long} className="px-150 pb-100 text-left text-xs font-button text-text-muted">
                {w.short}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0]}>
              {week.map((day) => {
                const some = drawn(day);
                const left = rows(day).length - some.length;
                const more = left > 0 ? words.more(left, day) : null;
                const addId = stopId({ kind: 'add', day });
                const moreId = stopId({ kind: 'more', day });
                return (
                  <Day key={day} day={day} number={words.number(day)} name={words.day(day)} outside={monthOf(day) !== monthOf(shown)} today={day === today} target={over === day}>
                    {(overIt) =>
                      ({
                        add: add && (
                          // Under the pointer, and where the keyboard is.
                          <span className={shows({ on: overIt || atId === addId })}>
                            <Button data-stop={addId} tabIndex={atId === addId ? 0 : -1} emphasis="low" size="xs" icon={<Glyph d={PLUS} small />} label={words.add(day)} onClick={() => add(day)} />
                          </span>
                        ),
                        rows: some.map((r) => {
                          const key = rowKey(r);
                          const id = stopId({ kind: 'row', day, row: key });
                          return (
                            <Entry
                              key={key}
                              stop={id}
                              row={key}
                              day={day}
                              dayName={words.day(day)}
                              content={row(r)}
                              tab={atId === id}
                              current={current === key}
                              drag={taken?.row === key ? taken.state : undefined}
                              onOpen={onOpen && ((e) => onOpen(r, e))}
                              menu={menu && { label: menu.label(r), open: (at) => menu.open(r, at) }}
                              naming={naming?.row === key ? naming : undefined}
                            />
                          );
                        }),
                        more: more && (
                          <span className="flex min-w-0">
                            <Button data-stop={moreId} tabIndex={atId === moreId ? 0 : -1} emphasis="low" size="xs" cut aria-label={more.label} aria-haspopup="dialog" onClick={(e) => onMore(e.currentTarget, day)}>
                              {more.text}
                            </Button>
                          </span>
                        ),
                      })
                    }
                  </Day>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {carry.carried && (
        <Carried from={carry.carried.size} follow={carry.carried.follow}>
          <Copy content={row(carry.carried.row)} />
        </Carried>
      )}
    </div>
  );
}

const shows = cva('flex', { variants: { on: { true: 'visible', false: 'invisible pointer-coarse:visible' } } });
const cell = cva('relative border-(length:--border-width-hairline) border-border-default p-0 align-top', {
  variants: { look: { plain: 'bg-surface-default', outside: 'bg-surface-sidebar', target: 'bg-primary-subtle' } },
});
const number = cva('flex h-button-height-xs min-w-button-height-xs items-center justify-center rounded-full px-100 text-xs', {
  variants: { look: { plain: 'text-text-default', outside: 'text-text-muted', today: 'bg-primary font-button text-on-primary' } },
});

function Day({ day, number: text, name, outside, today, target, children }: { day: string; number: string; name: string; outside: boolean; today: boolean; target: boolean; children: (over: boolean) => { add: ReactNode; rows: ReactNode; more: ReactNode } }) {
  const ref = useRef<HTMLTableCellElement>(null);
  const { add, rows, more } = children(useOver(ref, { touchStays: true }));
  return (
    <td ref={ref} data-day={day} height={DAY_HEIGHT} aria-current={today ? 'date' : undefined} className={cell({ look: target ? 'target' : outside ? 'outside' : 'plain' })}>
      <div className="flex min-w-0 flex-col gap-50 p-100">
        <div className="flex h-button-height-xs items-center justify-between">
          <span title={name} className={number({ look: today ? 'today' : outside ? 'outside' : 'plain' })}>
            {text}
          </span>
          {add}
        </div>
        {rows}
        {more}
      </div>
      {target && <span aria-hidden="true" className="pointer-events-none absolute inset-0 border-(length:--focus-width) border-focus" />}
    </td>
  );
}

const entry = cva(
  'flex h-button-height-xs w-full min-w-0 items-center gap-100 rounded-sm border-(length:--border-width-hairline) px-100 text-xs font-button select-none focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus',
  { variants: { look: { plain: 'border-transparent', current: 'border-focus', held: 'border-focus shadow-overlay', carried: 'border-focus opacity-(--button-disabled-opacity)', copy: 'border-transparent shadow-overlay' } } },
);
const colour = (hue?: Hue) => (hue ? `${tintClass[hue]} ${inkClass[hue]}` : 'bg-hover text-text-default');
const entryTools = cva('absolute top-0 right-0 flex rounded-sm bg-surface-raised', { variants: { on: { true: 'visible', false: 'invisible' } } });

type EntryProps = {
  content: CalendarRow;
  stop?: string;
  row?: string;
  day?: string;
  dayName?: string;
  tab?: boolean;
  current?: boolean;
  /** held: a finger has picked it up. carried: it is on its way from here.
   *  copy: under the pointer. */
  drag?: 'held' | 'carried' | 'copy';
  onOpen?: (e: MouseEvent<HTMLAnchorElement>) => void;
  menu?: { label: string; open: (at: HTMLElement) => void };
  naming?: { label: string; value: string; onSave: (name: string) => void; onClose: () => void };
};

/** The focus goes back to the name once its field is closed by a key. */
function useNaming(naming: EntryProps['naming'], link: RefObject<HTMLAnchorElement>) {
  const back = useRef(false);
  useEffect(() => {
    if (naming || !back.current) return;
    back.current = false;
    link.current?.focus();
  }, [naming, link]);
  return (key: boolean) => {
    back.current = key;
    naming?.onClose();
  };
}

function Entry({ content, stop, row, day, dayName, tab, current, drag, onOpen, menu, naming }: EntryProps) {
  const root = useRef<HTMLDivElement>(null);
  const link = useRef<HTMLAnchorElement>(null);
  const over = useOver(root);
  const close = useNaming(naming, link);
  const { name, href, icon, hue, about } = content;
  const showMenu = (e: SyntheticEvent<HTMLElement>) => {
    if (!menu || naming || !e.currentTarget.contains(e.target as Node)) return;
    e.preventDefault();
    menu.open(link.current!);
  };
  return (
    <div ref={root} data-row={row} data-on={day} className="relative min-w-0" onContextMenu={showMenu} onKeyDown={(e) => isMenuKey(e) && showMenu(e)}>
      {naming ? (
        <LineEditor kind="name" label={naming.label} value={naming.value} onSave={naming.onSave} onClose={close} />
      ) : (
        <a
          ref={link}
          href={href}
          data-stop={stop}
          data-holds=""
          draggable={false}
          tabIndex={tab ? 0 : -1}
          title={[name, about].filter(Boolean).join('\n')}
          aria-description={[dayName, about].filter(Boolean).join(', ')}
          aria-current={current || undefined}
          onClick={onOpen}
          className={`${entry({ look: drag ?? (current ? 'current' : 'plain') })} ${colour(hue)}`}
        >
          {icon && (
            <span aria-hidden="true" className="flex shrink-0">
              {icon}
            </span>
          )}
          <span className="truncate">{name}</span>
        </a>
      )}
      {/* The mouse's alone, as a card has it: the keyboard and a screen reader
          have Shift+F10. */}
      {menu && !naming && (
        <span className={entryTools({ on: over && !drag })}>
          <Button aria-hidden="true" tabIndex={-1} emphasis="low" size="xs" icon={<Dots />} label={menu.label} onClick={showMenu} />
        </span>
      )}
    </div>
  );
}

/** The one under the pointer. A tint is see-through, and the days' numbers
 *  would show through its name: it has a ground of its own. */
const Copy = ({ content }: { content: CalendarRow }) => (
  <div className="rounded-sm bg-surface-raised">
    <Entry content={content} drag="copy" />
  </div>
);

// ---- Rows in a list ----

type RowListProps<R> = {
  rows: readonly R[];
  finger: boolean;
  showMore: string;
  /** Their day, where they can be dragged from here. */
  day?: string;
  held?: string;
} & Pick<CalendarProps<R>, 'rowKey' | 'row' | 'onOpen' | 'menu' | 'naming' | 'current'>;

function RowList<R>({ rows, rowKey, row, onOpen, menu, naming, current, finger, showMore, day, held }: RowListProps<R>) {
  const [most, setMost] = useState(LISTED);
  // A new row stands last: it is drawn, or its name has no field.
  const namedAt = naming ? rows.findIndex((r) => rowKey(r) === naming.row) : -1;
  if (namedAt >= most) setMost(namedAt + 1);
  return (
    <>
      <ul className="m-0 flex list-none flex-col p-0">
        {rows.slice(0, most).map((r) => {
          const key = rowKey(r);
          return (
            <Line
              key={key}
              row={key}
              day={day}
              content={row(r)}
              finger={finger}
              look={held === key ? 'held' : current === key ? 'current' : 'plain'}
              onOpen={onOpen && ((e) => onOpen(r, e))}
              menu={menu && { label: menu.label(r), open: (at) => menu.open(r, at) }}
              naming={naming?.row === key ? naming : undefined}
            />
          );
        })}
      </ul>
      {rows.length > most && (
        <span className="flex p-100">
          <Button emphasis="low" size={finger ? 'finger' : 'sm'} onClick={() => setMost(most + LISTED)}>
            {showMore}
          </Button>
        </span>
      )}
    </>
  );
}

const line = cva('relative flex min-w-0 items-start gap-100 border-b-(length:--border-width-hairline) border-border-default last:border-transparent', {
  variants: { look: { plain: '', current: 'bg-primary-subtle', held: 'bg-surface-raised shadow-overlay' }, finger: { true: 'py-100', false: 'px-100 py-50' } },
});
// The whole line opens it, as a card does.
const lineName = cva('flex min-w-0 items-center gap-150 text-text-default outline-none after:absolute after:inset-0 after:rounded-sm focus-visible:after:border-(length:--focus-width) focus-visible:after:border-focus', {
  variants: { finger: { true: 'min-h-button-height-finger text-lg', false: 'min-h-button-height-sm text-sm font-button' } },
});

type LineProps = Pick<EntryProps, 'day' | 'content' | 'onOpen' | 'menu' | 'naming'> & { row: string; finger: boolean; look: 'plain' | 'current' | 'held' };

function Line({ row, day, content, finger, look, onOpen, menu, naming }: LineProps) {
  const link = useRef<HTMLAnchorElement>(null);
  const close = useNaming(naming, link);
  const showMenu = (e: SyntheticEvent<HTMLElement>) => {
    if (!menu || naming || !e.currentTarget.contains(e.target as Node)) return;
    e.preventDefault();
    menu.open(link.current!);
  };
  return (
    <li data-row={row} data-on={day} aria-current={look === 'current' || undefined} className={line({ look, finger })} onContextMenu={showMenu} onKeyDown={(e) => isMenuKey(e) && showMenu(e)}>
      <div className="flex w-full min-w-0 flex-col gap-50 pb-100">
        {naming ? (
          <LineEditor kind="name" label={naming.label} value={naming.value} finger={finger} onSave={naming.onSave} onClose={close} />
        ) : (
          <a ref={link} href={content.href} draggable={false} data-holds="" onClick={onOpen} className={lineName({ finger })}>
            {content.icon && (
              <span aria-hidden="true" className="flex shrink-0">
                {content.icon}
              </span>
            )}
            <span className="min-w-0 break-words">{content.name}</span>
          </a>
        )}
        {content.line}
      </div>
      {menu && !naming && (
        <span className="relative flex shrink-0">
          <Button emphasis="low" size={finger ? 'finger' : 'sm'} icon={<Dots />} label={menu.label} onClick={(e) => menu.open(e.currentTarget)} />
        </span>
      )}
    </li>
  );
}

// ---- A month on a phone ----

const mark = cva('flex min-h-button-height-finger w-full cursor-pointer flex-col items-center justify-center gap-50 rounded-lg focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus', {
  variants: { look: { plain: 'text-text-default', outside: 'text-text-muted', today: 'font-button text-primary', chosen: 'bg-primary font-button text-on-primary', target: 'bg-primary-subtle text-text-default outline-(length:--focus-width) outline-solid outline-focus' } },
});

function Phone<R>(props: CalendarProps<R> & { weeks: string[][]; rest: ReactNode }) {
  const { label, day: chosen, onDay, today, weeks, words, rows, rowKey, row, onOpen, menu, naming, current, add, move, rest } = props;
  const { root, taken, over, onPointerDown, carried } = useCarry(props);
  // What the keyboard goes to once it is drawn: a day, or a row.
  const wanted = useRef<string | null>(null);
  useLayoutEffect(() => {
    const to = wanted.current;
    wanted.current = null;
    if (to) root.current?.querySelector<HTMLElement>(to)?.focus();
  });
  const here = rows(chosen);
  return (
    <div
      ref={root}
      className="flex min-w-0 flex-col gap-200"
      onPointerDown={onPointerDown}
      onKeyDown={(e) => {
        const by = BY[e.key];
        const target = e.target as Element;
        const mod = (e.ctrlKey || e.metaKey) && e.shiftKey;
        if (!by || e.altKey || target.closest('input') || !root.current?.contains(target)) return;
        const key = target.closest<HTMLElement>('[data-row]')?.dataset.row;
        const to = addDays(chosen, by);
        if (key === undefined) {
          if (!target.closest('[data-day]') || e.shiftKey || e.ctrlKey || e.metaKey) return;
          wanted.current = `[data-day="${to}"] button`;
        } else {
          const r = here.find((x) => rowKey(x) === key);
          if (!mod || !move || r === undefined) return;
          wanted.current = `[data-row="${CSS.escape(key)}"] a`;
          move(r, to);
        }
        e.preventDefault();
        onDay(to);
      }}
    >
      <table aria-label={label} className="w-full table-fixed border-collapse">
        <thead>
          <tr>
            {words.weekdays.map((w) => (
              <th key={w.long} scope="col" abbr={w.long} className="pb-50 text-center text-xs font-button text-text-muted">
                {w.short}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0]}>
              {week.map((day) => {
                const on = rows(day);
                const isChosen = day === chosen;
                return (
                  <td key={day} data-day={day} className="p-0">
                    <button
                      type="button"
                      tabIndex={isChosen ? 0 : -1}
                      aria-label={words.marks(day, on.length)}
                      aria-pressed={isChosen}
                      aria-current={day === today ? 'date' : undefined}
                      className={mark({ look: over === day ? 'target' : isChosen ? 'chosen' : day === today ? 'today' : monthOf(day) !== monthOf(chosen) ? 'outside' : 'plain' })}
                      onClick={() => onDay(day)}
                    >
                      <span className="text-md leading-none">{words.number(day)}</span>
                      <span className="flex h-150 items-center gap-50">
                        {on.slice(0, DOTS).map((r) => {
                          const { hue = 'gray' } = row(r);
                          return <span key={rowKey(r)} className={`size-150 rounded-full ${isChosen && over !== day ? 'bg-on-primary' : inkFillClass[hue]}`} />;
                        })}
                      </span>
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {rest && <span className="flex">{rest}</span>}
      <section aria-label={words.day(chosen)} className="flex min-w-0 flex-col">
        <div className="flex min-h-button-height-finger items-center gap-100">
          <h3 className="m-0 mr-auto min-w-0 truncate text-md font-button">{words.day(chosen)}</h3>
          {add && <Button emphasis="low" size="finger" icon={<Glyph d={PLUS} />} label={words.add(chosen)} onClick={() => add(chosen)} />}
        </div>
        {here.length ? (
          <RowList key={chosen} rows={here} rowKey={rowKey} row={row} onOpen={onOpen} menu={menu} naming={naming} current={current} finger showMore={words.showMore} day={chosen} held={taken?.state === 'held' ? taken.row : undefined} />
        ) : (
          <p className="m-0 pb-200 text-sm text-text-muted">{words.none}</p>
        )}
      </section>
      {carried && (
        <Carried from={carried.size} follow={carried.follow}>
          <Copy content={row(carried.row)} />
        </Carried>
      )}
    </div>
  );
}
