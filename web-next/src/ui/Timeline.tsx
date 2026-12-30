import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type RefObject } from 'react';
import { cva } from 'class-variance-authority';
import { daysBetween, monthOf } from '../../../web/src/monthDays';
import { addDays, axisOf, dayAt, endX, rangeOf, scaleFor, ticksOf, xOf, type Axis, type Bar, type BarPart } from '../../../web/src/timelineBars';
import type { TimelineScale } from '../../../web/src/timelineScale';
import { Button } from './Button';
import { inkClass, tintClass } from './hues';
import { useNear } from './near';
import { Dots, isMenuKey, menuAt, RowListPanel, useNaming, type DatedRow, type NameField } from './RowList';
import { dragFrom, letHold } from './tableDrag';
import { blocks, type Block } from './tableGrid';
import { ToggleGroup } from './ToggleGroup';
import { useOver } from './useOver';
import { LineEditor } from './ValueEditor';

// The timeline of a database (spec 036, T036 to T038; mockups Timeline and
// PhoneTimeline): each row a line with its name and a bar over its days, by
// day, week or month. The names stay in sight as it scrolls sideways; on a
// phone, where a column of names would take half the screen, each stands above
// its bar. Which days a row has, and what a drag makes of them, is the
// caller's; the timeline owns the layout, the keyboard and the drag
// (web/src/timelineBars.ts has the rules).
//
// Nothing here is placed by a style: what stands before a bar, and what is as
// wide as it, is an empty svg, whose width is a number, as a table's is.
//
// Owns its look: no className or style from where it is used. Every string is
// the caller's, already translated.

export type TimelineWords = {
  /** The days in sight: "December 2026 to January 2027". */
  period: (from: string, to: string) => string;
  /** Over a line: "24 Dec", or a month's "Dec 2026". */
  tick: (day: string, scale: TimelineScale) => string;
  /** A bar's days: "26 Dec to 1 Jan", one for a single day. */
  span: (from: string, to: string) => string;
  /** "New on 24 December". */
  add: (day: string) => string;
  scale: string;
  scales: Record<TimelineScale, string>;
  today: string;
  /** Over the names. */
  name: string;
  showMore: string;
  done: string;
};

export type TimelineProps<R> = {
  label: string;
  today: string;
  /** 0 for Sunday to 6 for Saturday. */
  weekStart: number;
  /** Absent: the one that suits the days there are. */
  scale?: TimelineScale;
  onScale: (scale: TimelineScale) => void;
  words: TimelineWords;
  /** Those with a bar, in order. */
  rows: readonly R[];
  rowKey: (row: R) => string;
  row: (row: R) => DatedRow;
  bar: (row: R) => Bar;
  /** Those without: "3 without a date", which lists them. */
  undated?: { rows: readonly R[]; text: string; title: string };
  onOpen?: (row: R, e: MouseEvent<HTMLAnchorElement>) => void;
  menu?: { label: (row: R) => string; open: (row: R, anchor: HTMLElement) => void };
  /** The row whose name is a field: a new one, or Rename. */
  naming?: NameField & { row: string };
  /** The row whose page is open beside it. */
  current?: string;
  /** Brings this row and its bar in sight, once for each object. */
  show?: { row: string };
  /** A line at the end that makes a row on a day. */
  add?: (day: string) => void;
  /** Lets a bar be dragged, by a finger once it has held it, and moved with
   *  Ctrl/⌘+Shift and an arrow. Absent for who may only read. */
  move?: {
    /** Its ends can be dragged apart. */
    ends: boolean;
    /** Where a drag of so many days takes it. */
    drag: (row: R, part: BarPart, by: number) => Bar;
    to: (row: R, bar: Bar) => void;
  };
  /** Said under the heading: there are no rows. */
  empty?: string;
  /** On a phone. */
  finger?: boolean;
};

const SCALES: readonly TimelineScale[] = ['day', 'week', 'month'];
/** Pixels: the column of names, at most, and its share of a narrow view. */
const NAMES = 204;
const NAMES_SHARE = 0.4;
/** The least a bar is drawn: a day of a month is four pixels. */
const LEAST = 8;
/** What the button of a new row takes, and the words beside a bar. */
const ADD_WIDTH = 200;
const SPAN_WIDTH = 150;
/** An end is caught inside the bar where it is this wide, else beside it. */
const INSIDE = { wide: 24, finger: 72 };
// As in Table: above this many rows only what is near the screen is drawn.
const WINDOW_ABOVE = 200;
const BLOCK = 25;
const ROW_GUESS = { wide: 45, finger: 69 };

/** What a finger holds: an end, where it lands near one, level with the bar;
 *  else all of it. Pixels, as the ends are drawn. */
const NEAR = 24;
function partAt(bar: DOMRect, { clientX: x, clientY: y }: { clientX: number; clientY: number }): BarPart {
  if (y < bar.top - NEAR / 2 || x < bar.left - NEAR || x > bar.right + NEAR) return 'bar';
  const inside = bar.width >= INSIDE.finger ? NEAR : 0;
  return x < bar.left + inside ? 'from' : x > bar.right - inside ? 'to' : 'bar';
}

const PLUS = 'M12 5v14M5 12h14';
const Glyph = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-button-icon-size-sm shrink-0">
    <path d={d} />
  </svg>
);
/** Takes this much width, and shows nothing. */
const Space = ({ width }: { width: number }) => <svg width={Math.max(width, 0)} height="0" aria-hidden="true" className="block shrink-0" />;

/** A bar somebody holds: which, by what, and where it is now. */
type Taken = { row: string; part: BarPart; bar: Bar; state: 'held' | 'carried' };

export function Timeline<R>(props: TimelineProps<R>) {
  const { label, today, weekStart, scale: chosen, onScale, words, rows, rowKey, bar, undated, onOpen, menu, naming, current, add, move, empty, finger = false } = props;
  const range = useMemo(() => rangeOf(rows.map(bar), today), [rows, bar, today]);
  const scale = chosen ?? scaleFor(range);

  // ---- The days, and where it is scrolled ----
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = box.current!;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const names = finger ? 0 : Math.min(NAMES, Math.round(width * NAMES_SHARE));
  const room = Math.max(width - names, 1);
  const axis = useMemo(() => axisOf(range, scale, room, weekStart), [range, scale, room, weekStart]);
  /** Which half of a room is in sight, and the months of it. */
  const [seen, setSeen] = useState({ half: 0, from: '', to: '' });
  const look = () => {
    const left = box.current!.scrollLeft;
    const half = Math.floor((left * 2) / room);
    const from = monthOf(dayAt(axis, left));
    const to = monthOf(dayAt(axis, left + room - 1));
    setSeen((was) => (was.half === half && was.from === from && was.to === to ? was : { half, from, to }));
  };
  const left = useRef(0);
  const scrollTo = (to: number) => {
    box.current!.scrollLeft = to;
    left.current = box.current!.scrollLeft;
  };
  /** Nobody has scrolled it yet: it stays on today while the rows come in. */
  const still = useRef(true);
  const drawn = useRef<{ axis: Axis; room: number } | null>(null);
  useLayoutEffect(() => {
    if (!width) return;
    const was = drawn.current;
    drawn.current = { axis, room };
    // The day in the middle stays there, whatever became of the days: another
    // scale, a row dragged past the first day, another width.
    const middle = still.current || !was ? daysBetween(axis.from, today) + 0.5 : daysBetween(axis.from, was.axis.from) + (left.current + was.room / 2) / was.axis.dayWidth;
    scrollTo(Math.round(middle * axis.dayWidth - room / 2));
    look();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [axis, room, !width]);
  /** Brings a bar in sight: its beginning, where all of it does not fit. */
  const reveal = ({ from, to }: Bar) => {
    const [a, b] = [xOf(axis, from), endX(axis, to)];
    if (a >= left.current && b <= left.current + room) return;
    if (a < left.current + room && b > left.current && b - a > room) return;
    still.current = false;
    scrollTo(b - a > room - 48 ? a - 24 : a < left.current ? a - 24 : b - room + 24);
  };

  // ---- Which row the keyboard is at ----
  const root = useRef<HTMLDivElement>(null);
  const index = useMemo(() => new Map(rows.map((r, i) => [rowKey(r), i])), [rows, rowKey]);
  const [saved, setSaved] = useState<string | null>(null);
  const [inside, setInside] = useState(false);
  // Where it stood, for the one that takes its place.
  const lastIndex = useRef(0);
  const at = saved !== null && index.has(saved) ? saved : rows.length ? rowKey(rows[Math.min(saved === null ? 0 : lastIndex.current, rows.length - 1)]) : null;
  const rowOf = (key: string) => rows[index.get(key)!] as R | undefined;
  const wanted = useRef(false);
  const held = useRef<HTMLElement | null>(null);
  const focusAt = () => {
    const el = at === null ? null : root.current?.querySelector<HTMLElement>(`[data-stop="${CSS.escape(at)}"]`);
    el?.focus({ preventScroll: true });
    return el;
  };
  useLayoutEffect(() => {
    if (wanted.current) {
      wanted.current = false;
      focusAt()?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const r = at !== null && rowOf(at);
      if (r) reveal(bar(r));
    } else if (held.current && !held.current.isConnected) {
      // Drawing took the focus: its row is gone, and what took its place has it.
      held.current = null;
      if (document.activeElement === document.body) focusAt();
    }
    if (at !== null) lastIndex.current = index.get(at)!;
    if (saved !== null && at !== saved) setSaved(at);
  });
  const go = (key: string) => {
    wanted.current = true;
    setSaved(key);
  };

  // A new row's bar, or one that was given other dates, may be far to the side.
  const shown = useRef<Record<'named' | 'show', unknown>>({ named: undefined, show: undefined });
  useLayoutEffect(() => {
    const once = (what: 'named' | 'show', wish: unknown, key: string | undefined) => {
      if (shown.current[what] === wish || !width) return;
      const r = key === undefined ? undefined : rowOf(key);
      // It may still be on its way here.
      if (key !== undefined && r === undefined) return;
      shown.current[what] = wish;
      if (r !== undefined) reveal(bar(r));
    };
    once('named', naming?.row, naming?.row);
    once('show', props.show, props.show?.row);
  });

  // ---- A bar on its way ----
  const [taken, setTaken] = useState<Taken | null>(null);
  /** Read out: a bar moved by a key says nothing of itself. */
  const [said, setSaid] = useState('');
  // Read by the drag, which outlives the render it began in.
  const latest = useRef({ move, rowOf, axis });
  latest.current = { move, rowOf, axis };
  const lets = !!move;
  useEffect(() => (lets && root.current ? letHold(root.current) : undefined), [lets]);
  const onPointerDown = (e: PointerEvent<HTMLElement>) => {
    const target = e.target as HTMLElement;
    // A finger holds the row, whose bar is too thin for it.
    const el = target.closest<HTMLElement>(finger ? '[data-row]' : '[data-bar]');
    const key = el?.closest<HTMLElement>('[data-row]')?.dataset.row;
    const r = key === undefined ? undefined : rowOf(key);
    if (!move || r === undefined || key === undefined || target.closest('button, input')) return;
    const part = !finger ? ((target.closest<HTMLElement>('[data-end]')?.dataset.end ?? 'bar') as BarPart) : move.ends ? partAt(el!.querySelector('[data-bar]')!.getBoundingClientRect(), e) : 'bar';
    const from = bar(r);
    let next = from;
    const x0 = e.clientX + box.current!.scrollLeft;
    dragFrom(e.nativeEvent, root.current!, {
      axis: 'x',
      held: (on) => setTaken(on ? { row: key, part, bar: from, state: 'held' } : null),
      start: () => setTaken({ row: key, part, bar: from, state: 'carried' }),
      move: (x) => {
        const { move, rowOf, axis } = latest.current;
        const r = rowOf(key);
        if (!move || r === undefined || !box.current) return;
        const to = move.drag(r, part, Math.round((x + box.current.scrollLeft - x0) / axis.dayWidth));
        if (to.from === next.from && to.to === next.to) return;
        next = to;
        setTaken({ row: key, part, bar: to, state: 'carried' });
      },
      end: (dropped) => {
        setTaken(null);
        const { move, rowOf } = latest.current;
        const r = rowOf(key);
        if (dropped && r !== undefined && (next.from !== from.from || next.to !== from.to)) move?.to(r, next);
      },
    });
  };
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const target = e.target as Element;
    const key = target.closest<HTMLElement>('[data-row]')?.dataset.row;
    // In a name's field the keys are the field's.
    if (key === undefined || !index.has(key) || e.defaultPrevented || e.nativeEvent.isComposing || e.altKey || target.closest('input')) return;
    const mod = e.ctrlKey || e.metaKey;
    if (e.shiftKey) {
      const by = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
      const r = rowOf(key);
      if (!move || !mod || !by || r === undefined) return;
      e.preventDefault();
      const next = move.drag(r, 'bar', by);
      go(key);
      move.to(r, next);
      setSaid(words.span(next.from, next.to));
      return;
    }
    if (mod) return;
    const i = index.get(key)!;
    const to = e.key === 'ArrowUp' ? i - 1 : e.key === 'ArrowDown' ? i + 1 : e.key === 'Home' ? 0 : e.key === 'End' ? rows.length - 1 : null;
    if (to === null) return;
    e.preventDefault();
    if (rows[to] !== undefined) go(rowKey(rows[to]));
  };

  // ---- What is drawn ----
  const before = useRef<Block<R>[]>([]);
  const cut = useMemo(
    () => blocks(rows, BLOCK, rowKey, before.current, at === null ? [] : [at]),
    // The row in use only says which piece of a cut block stays.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, rowKey],
  );
  useLayoutEffect(() => {
    before.current = cut;
  }, [cut]);
  const windowed = rows.length > WINDOW_ABOVE;
  const [list, setList] = useState(false);
  const from = useRef<HTMLElement | null>(null);
  const ticks = useMemo(() => ticksOf(axis, ((seen.half - 2) * room) / 2, ((seen.half + 4) * room) / 2), [axis, room, seen.half]);

  const size = finger ? 'finger' : 'sm';
  const scales = <ToggleGroup label={words.scale} items={SCALES.map((value) => ({ value, label: words.scales[value] }))} value={scale} onChange={(to) => {
    // From here on the day in the middle is what stays.
    still.current = false;
    onScale(to);
  }} finger={finger} />;
  const back = (
    <Button size={size} onClick={() => scrollTo(Math.round((daysBetween(axis.from, today) + 0.5) * axis.dayWidth - room / 2))}>
      {words.today}
    </Button>
  );
  const rest = undated && undated.rows.length > 0 && (
    // Under the rows its edge is the page's, so it has one.
    <Button
      emphasis={finger ? undefined : 'low'}
      size={size}
      aria-haspopup="dialog"
      aria-expanded={list}
      onClick={(e) => {
        from.current = e.currentTarget;
        setList(true);
      }}
    >
      {undated.text}
      <Glyph d="M6 9l6 6 6-6" />
    </Button>
  );
  // With nothing in it to go to, the keyboard goes to the days themselves, and
  // scrolls them.
  const bare = !rows.length && !add;
  let start = 0;
  return (
    <div className="flex min-w-0 flex-col gap-200">
      <div className="flex min-w-0 flex-wrap items-center gap-200">
        <h2 className={title({ finger })}>{seen.from && words.period(`${seen.from}-01`, `${seen.to}-01`)}</h2>
        {!finger && rest}
        {scales}
        <span className={finger ? 'ml-auto flex' : 'flex'}>{back}</span>
      </div>
      {empty && <p className="m-0 text-sm text-text-muted">{empty}</p>}
      <div className={frame({ finger, bare })}>
        <div
          ref={box}
          // What fits needs no scrolling, and a line of rows is no place to
          // scroll up and down in.
          className="overflow-x-auto overflow-y-hidden outline-none"
          {...(bare && { tabIndex: 0, role: 'group', 'aria-label': label })}
          onScroll={(e) => {
            const now = e.currentTarget.scrollLeft;
            if (Math.abs(now - left.current) > 1) still.current = false;
            left.current = now;
            look();
          }}
        >
          <div ref={root} className="flex w-max min-w-full flex-col" onPointerDown={onPointerDown} onKeyDown={onKeyDown}>
            <div aria-hidden="true" className="flex h-button-height-md items-center border-b-(length:--border-width-hairline) border-border-default bg-surface-sidebar text-xs text-text-muted">
              {!finger && (
                <span className={nameCell({ head: true })}>
                  <Space width={names - 1} />
                  <span className="w-0 min-w-full truncate px-200 font-button">{words.name}</span>
                </span>
              )}
              <Space width={ticks.length ? xOf(axis, ticks[0].from) : axis.width} />
              {ticks.map((tick) => (
                <span key={tick.from} className="flex shrink-0 flex-col">
                  <Space width={endX(axis, tick.to) - xOf(axis, tick.from)} />
                  <span className={tickName({ now: tick.from <= today && today <= tick.to })}>{words.tick(tick.from, scale)}</span>
                </span>
              ))}
              {ticks.length > 0 && <Space width={axis.width - endX(axis, ticks[ticks.length - 1].to)} />}
            </div>
            <div className="relative">
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex">
                <Space width={names} />
                <svg width={axis.width} className="block h-full shrink-0">
                  {ticks.slice(1).map((tick) => {
                    const x = xOf(axis, tick.from) + 0.5;
                    return <line key={tick.from} x1={x} x2={x} y1="0" y2="100%" strokeWidth="1" className="stroke-border-default" />;
                  })}
                  <rect data-today="" x={xOf(axis, today) + Math.round(axis.dayWidth / 2) - 1} width="2" height="100%" className="fill-primary" />
                </svg>
              </div>
              <div
                role="list"
                aria-label={label}
                className="relative"
                onFocus={(e) => {
                  const key = (e.target as Element).closest<HTMLElement>('[data-row]')?.dataset.row;
                  if (key === undefined) return;
                  held.current = e.target as HTMLElement;
                  setInside(true);
                  if (key !== saved) setSaved(key);
                  // Come to by Tab: its bar may be far to the side.
                  const r = !wanted.current && e.target.matches('[data-stop]:focus-visible') && rowOf(key);
                  if (r) reveal(bar(r));
                }}
                onBlur={(e) => {
                  // Taken off the screen it is not left: see the effect above.
                  if (!e.target.isConnected || e.currentTarget.contains(e.relatedTarget)) return;
                  held.current = null;
                  setInside(false);
                }}
              >
                {width > 0 &&
                  cut.map((b) => {
                    const first = start;
                    start += b.rows.length;
                    const holds = (key: string | null | undefined): key is string => typeof key === 'string' && index.has(key) && index.get(key)! >= first && index.get(key)! < first + b.rows.length;
                    return (
                      <Lines<R>
                        key={b.id}
                        rows={b.rows}
                        start={first}
                        total={rows.length}
                        shared={props}
                        axis={axis}
                        names={names}
                        room={room}
                        box={box}
                        windowed={windowed}
                        first={first < BLOCK || !!b.cut}
                        at={holds(at) ? at : null}
                        inside={holds(at) && inside}
                        taken={holds(taken?.row) ? taken : null}
                        naming={holds(naming?.row) ? naming : undefined}
                        current={holds(current) ? current : undefined}
                      />
                    );
                  })}
              </div>
              {add && width > 0 && <AddLine add={add} words={words} axis={axis} names={names} room={room} today={today} half={seen.half} box={box} finger={finger} />}
            </div>
          </div>
        </div>
      </div>
      {finger && rest && <span className="flex">{rest}</span>}
      <span role="status" className="absolute size-(--border-width-hairline) overflow-hidden">
        {said}
      </span>
      <RowListPanel
        rows={list ? undated?.rows : null}
        rowKey={rowKey}
        row={props.row}
        from={from}
        finger={finger}
        title={undated?.title ?? ''}
        doneLabel={words.done}
        showMore={words.showMore}
        onClose={() => setList(false)}
        onOpen={onOpen}
        menu={menu}
      />
    </div>
  );
}

const title = cva('m-0 mr-auto min-w-0 truncate text-lg font-button', { variants: { finger: { true: 'w-full', false: '' } } });
// On a phone from edge to edge of its place: an edge on both sides would cost
// what a day is wide.
const frame = cva('border-border-default', {
  variants: {
    finger: { true: 'border-y-(length:--border-width-hairline)', false: 'overflow-hidden rounded-lg border-(length:--border-width-hairline)' },
    // The days' own outline would be cut off at the frame's edge.
    bare: { true: 'has-focus-visible:outline-(length:--focus-width) has-focus-visible:outline-solid has-focus-visible:outline-focus', false: '' },
  },
});
const nameCell = cva('sticky left-0 z-(--layer-raised) flex shrink-0 flex-col self-stretch border-r-(length:--border-width-hairline) border-border-default', {
  variants: { head: { true: 'justify-center bg-surface-sidebar', false: 'bg-surface-default' }, edge: { true: 'border-b-(length:--border-width-hairline)', false: '' } },
});
const tickName = cva('w-0 min-w-full truncate px-100', { variants: { now: { true: 'font-button text-primary', false: '' } } });

// ---- A block of rows ----

type LinesProps<R> = {
  rows: readonly R[];
  /** How many stand before it, and how many there are. */
  start: number;
  total: number;
  shared: TimelineProps<R>;
  axis: Axis;
  names: number;
  room: number;
  box: RefObject<HTMLDivElement>;
  windowed: boolean;
  first: boolean;
  /** Its row in the tab order, and whether the focus is there. */
  at: string | null;
  inside: boolean;
  taken: Taken | null;
  naming?: NameField & { row: string };
  current?: string;
};

function LinesOf<R>({ rows, start, total, shared, axis, names, room, box, windowed, first, at, inside, taken, naming, current }: LinesProps<R>) {
  const { rowKey, row, bar, onOpen, menu, move, words, finger = false } = shared;
  const { ref, drawn, height } = useNear(windowed, at !== null || taken !== null || !!naming, rows.length, finger ? ROW_GUESS.finger : ROW_GUESS.wide, first);
  return (
    <div ref={ref} aria-hidden={drawn ? undefined : true}>
      {!drawn ? (
        <svg width="1" height={height} className="block" />
      ) : (
        rows.map((r, i) => {
          const key = rowKey(r);
          const mine = taken?.row === key ? taken : null;
          return (
            <Line
              key={key}
              row={key}
              place={start + i + 1}
              total={total}
              edge={!!shared.add || start + i + 1 < total}
              content={row(r)}
              bar={mine?.bar ?? bar(r)}
              words={words}
              axis={axis}
              names={names}
              room={room}
              box={box}
              finger={finger}
              tab={at === key}
              look={mine ? mine.state : at === key && inside ? 'focused' : 'plain'}
              current={current === key}
              ends={!!move?.ends}
              moves={!!move}
              onOpen={onOpen && ((e) => onOpen(r, e))}
              menu={menu && { label: menu.label(r), open: (anchor) => menu.open(r, anchor) }}
              naming={naming?.row === key ? naming : undefined}
            />
          );
        })
      )}
    </div>
  );
}
// Drawn again only when something of its own changed: a bar on its way must
// not draw five thousand.
const Lines = memo(LinesOf, (a, b) => {
  const { shared: x, ...restA } = a;
  const { shared: y, ...restB } = b;
  return (
    Object.entries(restA).every(([k, v]) => Object.is(v, (restB as Record<string, unknown>)[k])) &&
    x.rowKey === y.rowKey &&
    x.row === y.row &&
    x.bar === y.bar &&
    x.onOpen === y.onOpen &&
    x.menu === y.menu &&
    !x.add === !y.add &&
    !x.move === !y.move &&
    x.move?.ends === y.move?.ends &&
    x.words === y.words &&
    x.finger === y.finger
  );
}) as typeof LinesOf;

// ---- One row ----

const lineLook = cva('relative flex', {
  variants: {
    finger: { true: 'flex-col select-none', false: 'h-button-height-finger items-stretch' },
    edge: { true: '', false: '' },
  },
  compoundVariants: [{ finger: true, edge: true, class: 'border-b-(length:--border-width-hairline) border-border-default' }],
});
// The names' part has its own piece of the edge under a row: the lines of the
// days, scrolled under it, would show through the row's. Under the very last
// row is the frame's own.
const daysLook = cva('flex w-full items-center', { variants: { edge: { true: 'border-b-(length:--border-width-hairline) border-border-default', false: '' } } });
const nameLook = cva('min-w-0 truncate text-text-default focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus', {
  variants: {
    // On a phone it has a ground of its own: the lines of the days would run
    // through it.
    finger: { true: 'flex min-h-button-height-finger items-center gap-150 rounded-sm bg-surface-default pr-200 text-lg', false: 'flex min-h-button-height-xs items-center gap-100 rounded-sm text-sm font-button' },
  },
});
const barLook = cva('relative flex rounded-md border-(length:--border-width-hairline) focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus', {
  variants: {
    finger: { true: 'h-400', false: 'h-button-height-sm' },
    // held: a finger has picked it up. carried: it is on its way.
    look: { plain: '', focused: 'outline-(length:--focus-width) outline-solid outline-focus', held: 'shadow-overlay outline-(length:--focus-width) outline-solid outline-focus', carried: 'shadow-overlay outline-(length:--focus-width) outline-solid outline-focus' },
    moves: { true: 'cursor-grab', false: 'cursor-pointer' },
  },
});
const endLook = cva('absolute flex cursor-ew-resize items-center justify-center', {
  variants: {
    finger: { true: 'inset-y-0 w-600', false: 'inset-y-0 w-200' },
    at: { from: '', to: '' },
    within: { true: '', false: '' },
  },
  compoundVariants: [
    { at: 'from', within: true, class: 'left-0' },
    { at: 'from', within: false, class: 'right-full' },
    { at: 'to', within: true, class: 'right-0' },
    { at: 'to', within: false, class: 'left-full' },
  ],
});
const spanLook = cva('pointer-events-none absolute z-(--layer-raised) flex h-button-height-xs items-center rounded-sm bg-pill-default px-200 text-xs whitespace-nowrap text-pill-text', {
  // Past the ends a finger holds, which are wider.
  variants: { finger: { true: '', false: '' }, side: { right: 'left-full', left: 'right-full', in: 'left-300' } },
  compoundVariants: [
    { finger: true, side: 'right', class: 'ml-600' },
    { finger: true, side: 'left', class: 'mr-600' },
    { finger: false, side: 'right', class: 'ml-300' },
    { finger: false, side: 'left', class: 'mr-300' },
  ],
});
const nameTools = cva('absolute inset-y-0 right-0 flex items-center bg-surface-default pr-100', { variants: { on: { true: 'visible', false: 'invisible' } } });

type LineProps = {
  row: string;
  place: number;
  total: number;
  edge: boolean;
  content: DatedRow;
  bar: Bar;
  words: TimelineWords;
  axis: Axis;
  names: number;
  room: number;
  box: RefObject<HTMLDivElement>;
  finger: boolean;
  tab: boolean;
  look: 'plain' | 'focused' | 'held' | 'carried';
  current: boolean;
  ends: boolean;
  moves: boolean;
  onOpen?: (e: MouseEvent<HTMLAnchorElement>) => void;
  menu?: { label: string; open: (at: HTMLElement) => void };
  naming?: NameField;
};

function Line({ row, place, total, edge, content, bar, words, axis, names, room, box, finger, tab, look, current, ends, moves, onOpen, menu, naming }: LineProps) {
  const root = useRef<HTMLDivElement>(null);
  const link = useRef<HTMLAnchorElement>(null);
  const over = useOver(root, { on: !finger });
  const close = useNaming(naming, link);
  /** The tap leaves a field: it closes that, and opens nothing. */
  const typing = useRef(false);
  const showMenu = menuAt(menu, link, naming);
  const { name, href, icon, hue, about } = content;
  const x = xOf(axis, bar.from);
  const width = Math.max(endX(axis, bar.to) - x, LEAST);
  const span = words.span(bar.from, bar.to);
  const grabbed = look === 'held' || look === 'carried';
  const within = width >= (finger ? INSIDE.finger : INSIDE.wide);
  const left = box.current?.scrollLeft ?? 0;
  const side = x + width + SPAN_WIDTH <= left + room ? 'right' : x - SPAN_WIDTH >= left ? 'left' : 'in';

  const title = naming ? (
    <LineEditor kind="name" label={naming.label} value={naming.value} finger={finger} onSave={naming.onSave} onClose={close} />
  ) : (
    <a
      ref={link}
      href={href}
      data-stop={row}
      data-holds=""
      draggable={false}
      tabIndex={tab ? 0 : -1}
      title={[name, about].filter(Boolean).join('\n')}
      aria-description={[span, about].filter(Boolean).join(', ')}
      aria-current={current || undefined}
      onClick={onOpen}
      className={nameLook({ finger })}
    >
      {icon && (
        <span aria-hidden="true" className="flex shrink-0">
          {icon}
        </span>
      )}
      <span className="truncate">{name}</span>
    </a>
  );
  const barProps = { 'data-bar': '', 'data-holds': '', 'aria-hidden': true, className: `${barLook({ finger, look, moves })} ${hue ? `${tintClass[hue]} ${inkClass[hue]}` : 'bg-hover text-text-muted'}` };
  const inBar = (
    <>
      <Space width={width - 2} />
      {ends &&
        (['from', 'to'] as const).map((end) => (
          <span key={end} data-end={end} className={endLook({ finger, at: end, within })}>
            {(grabbed || over) && <span className="h-300 w-50 rounded-full bg-text-default" />}
          </span>
        ))}
    </>
  );
  const drawn = (
    <div className="relative flex shrink-0 rounded-md bg-surface-default">
      {/* The same link, for the pointer: the keyboard and a screen reader have
          the name's. On a phone it is too thin to be one, and the row opens. */}
      {finger ? (
        <div {...barProps}>{inBar}</div>
      ) : (
        <a {...barProps} href={href} tabIndex={-1} draggable={false} title={[name, span, about].filter(Boolean).join('\n')} onClick={onOpen}>
          {inBar}
        </a>
      )}
      {grabbed && <span className={spanLook({ finger, side })}>{span}</span>}
    </div>
  );
  const shared = { ref: root, role: 'listitem', 'aria-setsize': total, 'aria-posinset': place, 'data-row': row, onContextMenu: showMenu, onKeyDown: (e: KeyboardEvent<HTMLElement>) => isMenuKey(e) && showMenu(e) };
  if (finger) {
    return (
      // A tap anywhere on it opens the row, but on its buttons and its field.
      <div
        {...shared}
        className={lineLook({ finger, edge })}
        onPointerDown={() => {
          typing.current = document.activeElement instanceof HTMLInputElement;
        }}
        onClick={(e) => {
          if (typing.current || !e.currentTarget.contains(e.target as Node) || (e.target as Element).closest('a, button, input')) return;
          // With its keys: a narrow window on a computer looks like this too.
          const { ctrlKey, metaKey, shiftKey } = e;
          link.current?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey, metaKey, shiftKey }));
        }}
      >
        {/* As wide as the screen, and stays there. */}
        <div className="sticky left-0 flex flex-col self-start">
          <Space width={room} />
          <div className="flex w-0 min-w-full items-center">
            {title}
            {menu && !naming && (
              <span className="ml-auto flex shrink-0 bg-surface-default">
                <Button emphasis="low" size="finger" icon={<Dots />} label={menu.label} onClick={(e) => menu.open(e.currentTarget)} />
              </span>
            )}
          </div>
        </div>
        <div className="flex pb-200">
          <Space width={x} />
          {drawn}
        </div>
      </div>
    );
  }
  return (
    <div {...shared} className={lineLook({ finger, edge })}>
      <div className={nameCell({ head: false, edge })}>
        <Space width={names - 1} />
        <div className={nameRow({ current })}>
          {title}
          {/* The mouse's alone, as a card has it: the keyboard and a screen
              reader have Shift+F10. */}
          {menu && !naming && (
            <span className={nameTools({ on: over && !grabbed })}>
              <Button aria-hidden="true" tabIndex={-1} emphasis="low" size="xs" icon={<Dots />} label={menu.label} onClick={showMenu} />
            </span>
          )}
        </div>
      </div>
      <div className={daysLook({ edge })}>
        <Space width={x} />
        {drawn}
      </div>
    </div>
  );
}
const nameRow = cva('relative flex h-full w-0 min-w-full items-center px-200', { variants: { current: { true: 'bg-primary-subtle', false: '' } } });

// ---- A new one ----

/** The last line: its button stands at a day, goes along under the pointer, and
 *  by a day with ← and →. A press anywhere on the line is one on that day. */
function AddLine({ add, words, axis, names, room, today, half, box, finger }: { add: (day: string) => void; words: TimelineWords; axis: Axis; names: number; room: number; today: string; half: number; box: RefObject<HTMLDivElement>; finger: boolean }) {
  const track = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLSpanElement>(null);
  const [day, setDay] = useState(today);
  const last = addDays(axis.from, axis.days - 1);
  const shown = day < axis.from ? axis.from : day > last ? last : day;
  // It stays in sight as the days go by, unless the keyboard is on it.
  useEffect(() => {
    if (!box.current || button.current?.contains(document.activeElement)) return;
    const from = dayAt(axis, box.current.scrollLeft);
    const to = dayAt(axis, box.current.scrollLeft + room - 1);
    setDay((was) => (was >= from && was <= to ? was : from <= today && today <= to ? today : addDays(from, Math.floor(daysBetween(from, to) / 2))));
  }, [axis, room, half, box, today]);
  const under = (e: { clientX: number }) => dayAt(axis, e.clientX - track.current!.getBoundingClientRect().left);
  const press = (e: MouseEvent) => {
    // The button is the day it says, and beside it the line is where it is
    // pressed. A key's press counts no clicks, and has no place.
    const on = e.detail > 0 && !button.current!.contains(e.target as Node) ? under(e) : shown;
    setDay(on);
    add(on);
  };
  return (
    <div className="relative flex">
      {!finger && (
        <div className={nameCell({ head: false })}>
          <Space width={names - 1} />
        </div>
      )}
      <div ref={track} className="flex cursor-pointer items-center py-100" onPointerMove={(e) => e.pointerType === 'mouse' && setDay(under(e))} onClick={press}>
        <Space width={Math.min(xOf(axis, shown), axis.width - ADD_WIDTH)} />
        <span
          ref={button}
          // A ground of its own: the lines of the days would run through it.
          className="flex rounded-button bg-surface-default"
          onKeyDown={(e) => {
            const by = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
            if (!by || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
            e.preventDefault();
            setDay(addDays(shown, shown === (by < 0 ? axis.from : last) ? 0 : by));
          }}
        >
          <Button emphasis="low" size={finger ? 'finger' : 'sm'} icon={<Glyph d={PLUS} />}>
            {words.add(shown)}
          </Button>
        </span>
        <Space width={axis.width - Math.min(xOf(axis, shown), axis.width - ADD_WIDTH) - ADD_WIDTH} />
      </div>
    </div>
  );
}
