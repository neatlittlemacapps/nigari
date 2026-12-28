import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode, type RefObject } from 'react';
import { cva } from 'class-variance-authority';
import { gapIndex } from '../../../web/src/columnOrder';
import { scrollParent } from '../../../web/src/dragScroll';
import { Tooltip } from '@base-ui/react/tooltip';
import { Button } from './Button';
import { Card, type CardContent, type CardNaming, type CardProps } from './Card';
import { DropLine } from './DropLine';
import { useNear } from './near';
import { dragFrom, letHold } from './tableDrag';
import { blocks, type Block } from './tableGrid';

// The board of a database (spec 036, T008; mockup Main and E1): a column for
// each group with its cards, side by side in a box that scrolls sideways, and
// with `lanes` a row of them for each lane. The caller says which cards stand
// in a column and what a card shows; the board owns the layout, the keyboard,
// the drag and what is drawn.
//
// On a phone the columns stay side by side, one nearly as wide as the screen
// and the next at its edge, so that a swipe goes through them.
//
// The columns are a table's, for its widths: they are numbers, and a class
// cannot hold one (as in Table). It says nothing of it to a screen reader,
// which hears a list of cards for each column.
//
// Owns its look: no className or style from where it is used. Every string is
// the caller's, already translated.

export type BoardColumn = { key: string; label: string; heading: ReactNode; count: string; /** The count read out: "3 cards". */ countLabel: string; /** Keeps its place, after those that move. */ fixed?: boolean };
export type BoardLane = BoardColumn & { open: boolean; /** Names the arrow: "Fold Website". */ toggleLabel: string };
/** Where a card stands. `lane` is absent on a board without lanes. */
export type BoardCell = { column: string; lane?: string };

export type BoardProps<R> = {
  label: string;
  columns: readonly BoardColumn[];
  lanes?: readonly BoardLane[];
  onToggleLane?: (key: string) => void;
  /** The cards of a cell, in order. The same list as long as nothing changed:
   *  only what changed is drawn again. A card may stand in several. */
  cards: (cell: BoardCell) => readonly R[];
  cardKey: (row: R) => string;
  card: (row: R) => CardContent;
  onOpen?: (row: R, e: MouseEvent<HTMLAnchorElement>) => void;
  menu?: { label: (row: R) => string; open: (row: R, anchor: HTMLElement) => void };
  /** The card whose name is a field, in the first of its cells: a new one, or
   *  Rename. */
  naming?: CardNaming & { card: string };
  /** The card whose page is open beside the board. */
  current?: string;
  /** + in a column, or in each cell of a board with lanes; null where a row
   *  cannot be given the group's value. */
  add?: { label: (column: BoardColumn, lane?: BoardLane) => string | null; add: (cell: BoardCell) => void };
  /** Lets a card be dragged, by a finger too once it has held it, and moved
   *  with Ctrl/⌘+Shift and an arrow. `place` says before which of the cell's
   *  cards it would stand (their number for the end); null where it cannot
   *  go. Absent for who may only read. */
  move?: { place: (row: R, from: BoardCell, to: BoardCell) => number | null; move: (row: R, from: BoardCell, to: BoardCell) => void };
  /** Makes a column's heading a button with a menu. */
  columnMenu?: { label: (column: BoardColumn) => string; open: (column: string, anchor: HTMLElement) => void };
  /** Lets a column be dragged by its heading, by a finger too once it has held
   *  it, and moved with Ctrl/⌘+Shift and ← or →: to `gap`, before which of the
   *  columns drawn (their number for the end). A `fixed` one stays last. */
  moveColumn?: (column: string, gap: number) => void;
  /** Under the board: "1 column is hidden: Dropped, 2 cards." */
  hidden?: { text: string; show?: { text: string; onClick: () => void } };
  /** On a phone. */
  finger?: boolean;
};

// Pixels, as the mockup has them.
const WIDTH = { wide: 224, finger: 306 };
const GAP = 12;
/** How far beside the board a card may be let go. */
const BESIDE = 24;
// As in Table: above this many cards only what is near the screen is drawn.
const WINDOW_ABOVE = 200;
const BLOCK = 20;
const CARD_GUESS = { wide: 88, finger: 120 };
/** How many columns are drawn before the browser says what is on the screen. */
const FIRST = 8;

/** What the arrow keys stop at. `more` is a card's button for the rest of it. */
type Stop = { kind: 'head' | 'add' | 'card' | 'more' | 'lane'; column: string; lane?: string; card?: string };
const stopId = (s: Stop) => JSON.stringify([s.kind === 'more' ? 'card' : s.kind, s.lane ?? null, s.kind === 'lane' ? null : s.column, s.card ?? null]);
const cellId = (c: BoardCell) => JSON.stringify([c.lane ?? null, c.column]);
const sameCell = (a: BoardCell, b: BoardCell) => a.column === b.column && a.lane === b.lane;

type Cell<R> = BoardCell & { id: string; rows: readonly R[]; blocks: Block<R>[]; index: Map<string, number> };
/** A card a finger holds (`held`), or one on its way (`carried`). */
type Taken = { card: string; from: BoardCell; state: 'held' | 'carried' };
type Landing = { cell: string; gap: number };
/** A column a finger holds, or one on its way, and where to. */
type Shift = { column: string; gap: number | null };

const Plus = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className="size-button-icon-size-sm">
    <path d="M12 5v14M5 12h14" />
  </svg>
);
const Arrow = ({ open }: { open: boolean }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className="size-button-icon-size-md text-text-muted">
    <path d={open ? 'M6 9l6 6 6-6' : 'M9 6l6 6-6 6'} />
  </svg>
);
/** Read as "3 cards", not "3" (as in Table). */
const Count = ({ of }: { of: { count: string; countLabel: string } }) => (
  <span role="img" aria-label={of.countLabel} className="shrink-0 text-xs text-text-muted">
    {of.count}
  </span>
);

const columnLook = cva('flex min-w-0 flex-col gap-200 rounded-xl border-(length:--border-width-hairline) bg-surface-sidebar p-200', {
  variants: { over: { true: 'border-focus', false: 'border-transparent' }, lifted: { true: 'opacity-(--button-disabled-opacity)', false: '' } },
});
const headLook = cva('flex min-w-0 items-center gap-200 pl-100', {
  variants: { finger: { true: 'min-h-button-height-finger', false: 'min-h-button-height-sm' }, moves: { true: 'cursor-grab select-none', false: '' } },
});
const headButton = cva('flex min-w-0 items-center rounded-sm text-left hover:bg-hover focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus', {
  variants: { finger: { true: 'min-h-button-height-finger', false: 'min-h-button-height-xs' }, moves: { true: 'cursor-grab', false: 'cursor-pointer' } },
});

/** Each cell with its cards in blocks; a card keeps its block (tableGrid). */
function useCells<R>({ columns, lanes, cards, cardKey }: BoardProps<R>, inUse: RefObject<string | undefined>): Cell<R>[] {
  const before = useRef(new Map<string, Cell<R>>());
  const cells = useMemo(() => {
    const cell = (at: BoardCell): Cell<R> => {
      const id = cellId(at);
      const rows = cards(at);
      const was = before.current.get(id);
      if (was?.rows === rows) return was;
      return { ...at, id, rows, blocks: blocks(rows, BLOCK, cardKey, was?.blocks, inUse.current ? [inUse.current] : []), index: new Map(rows.map((r, i) => [cardKey(r), i])) };
    };
    const all = lanes ? lanes.filter((l) => l.open).flatMap((l) => columns.map((c) => cell({ column: c.key, lane: l.key }))) : columns.map((c) => cell({ column: c.key }));
    return all;
    // cardKey is the caller's function and may be new on each of its renders;
    // the card in use only says which piece of a cut block stays.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [columns, lanes, cards]);
  useLayoutEffect(() => {
    before.current = new Map(cells.map((c) => [c.id, c]));
  }, [cells]);
  return cells;
}

export function Board<R>(props: BoardProps<R>) {
  const { label, columns, lanes, onToggleLane, cardKey, add, move, columnMenu, moveColumn, hidden, finger = false } = props;
  const table = useRef<HTMLTableElement>(null);
  const inUse = useRef<string>();
  const cells = useCells(props, inUse);
  const byId = useMemo(() => new Map(cells.map((c) => [c.id, c])), [cells]);
  const cellAt = (at: BoardCell) => byId.get(cellId(at));
  const rowOf = (cell: BoardCell, card: string) => {
    const c = cellAt(cell);
    const i = c?.index.get(card);
    return i === undefined ? undefined : c!.rows[i];
  };
  const windowed = cells.reduce((n, c) => n + c.rows.length, 0) > WINDOW_ABOVE;
  const form = finger ? 'finger' : 'wide';
  const step = WIDTH[form] + GAP;
  /** Cards whose rest is shown: a glance, forgotten when the board goes. */
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const toggle = useRef((card: string) =>
    setOpened((was) => {
      const now = new Set(was);
      if (!now.delete(card)) now.add(card);
      return now;
    }),
  ).current;

  const movable = columns.filter((c) => !c.fixed);

  // ---- one Tab stop ----

  const addLabel = (column: string, lane?: string) => {
    const c = columns.find((x) => x.key === column);
    return (c && add?.label(c, lanes?.find((l) => l.key === lane))) ?? null;
  };
  /** What stands under one another in a column, the lanes' headings too. */
  const down = (column: string): Stop[] => {
    const cardsOf = (lane?: string): Stop[] => (cellAt({ column, lane })?.rows ?? []).map((r) => ({ kind: 'card', column, lane, card: cardKey(r) }));
    const plus = (lane?: string): Stop[] => (addLabel(column, lane) === null ? [] : [{ kind: 'add', column, lane }]);
    const head: Stop[] = columnMenu ? [{ kind: 'head', column }] : [];
    if (!lanes) return [...head, ...plus(), ...cardsOf()];
    return [...head, ...lanes.flatMap((l) => [...(onToggleLane ? [{ kind: 'lane', column, lane: l.key } as Stop] : []), ...(l.open ? [...cardsOf(l.key), ...plus(l.key)] : [])])];
  };
  const first = (): Stop | null => {
    const filled = cells.find((c) => c.rows.length);
    if (filled) return { kind: 'card', column: filled.column, lane: filled.lane, card: cardKey(filled.rows[0]) };
    for (const c of columns) {
      const [stop] = down(c.key);
      if (stop) return stop;
    }
    return null;
  };
  const stands = (s: Stop): boolean => {
    if (s.kind === 'lane') return !!onToggleLane && !!lanes?.some((l) => l.key === s.lane);
    if (s.kind === 'head') return !!columnMenu && columns.some((c) => c.key === s.column);
    if (s.kind === 'add') return !!cellAt(s) && addLabel(s.column, s.lane) !== null;
    const row = rowOf(s, s.card!);
    return row !== undefined && (s.kind !== 'more' || !!props.card(row).rest);
  };
  const [saved, setSaved] = useState<Stop | null>(null);
  // Where the card in use stood, for the one that takes its place.
  const lastIndex = useRef(0);
  // Where a card was moved to: it may stand in other cells as well.
  const sent = useRef<(BoardCell & { card: string }) | null>(null);
  /** The stop in the tab order: where the focus was, or its card in the cell
   *  it moved to, or what took its place. */
  const settle = (): Stop | null => {
    if (!saved) return first();
    if (stands(saved)) return saved;
    if (saved.card !== undefined) {
      // Its second button went, it was moved from here, or it is elsewhere now.
      const has = (c?: BoardCell | null) => (c ? cellAt(c) : undefined)?.index.has(saved.card!);
      const to = sent.current;
      const moved = has(saved) ? saved : to?.card === saved.card && has(to) ? to : cells.find(has);
      if (moved) return { kind: 'card', column: moved.column, lane: moved.lane, card: saved.card };
      const rows = cellAt(saved)?.rows;
      if (rows?.length) return { kind: 'card', column: saved.column, lane: saved.lane, card: cardKey(rows[Math.min(lastIndex.current, rows.length - 1)]) };
      const plus: Stop = { kind: 'add', column: saved.column, lane: saved.lane };
      if (stands(plus)) return plus;
    }
    return first();
  };
  const at = settle();
  const atId = at && stopId(at);
  const find = (s: Stop | null): HTMLElement | null => {
    const el = s && table.current?.querySelector<HTMLElement>(`[data-stop="${CSS.escape(stopId(s))}"]`);
    if (!el || !s || s.card === undefined) return el ?? null;
    return (s.kind === 'more' && el.querySelector<HTMLElement>('[data-more]')) || el.querySelector('a');
  };
  const wanted = useRef<Stop | null>(null);
  const held = useRef<HTMLElement | null>(null);
  const go = (to: Stop) => {
    wanted.current = to;
    setSaved(to);
  };
  useLayoutEffect(() => {
    // The card's block is drawn by now.
    const to = wanted.current;
    wanted.current = null;
    if (to) find(to)?.focus();
    // Drawing took the focus: its card moved or is gone. As in Table it goes
    // back there, or to what took its place, and nothing scrolls.
    else if (held.current && document.activeElement === document.body) {
      const back = held.current.isConnected ? held.current : find(at);
      held.current = null;
      back?.focus({ preventScroll: true });
    } else if (held.current && !held.current.isConnected) held.current = null;
    if (saved && at && !stands(saved)) setSaved(at);
    if (at?.card !== undefined) lastIndex.current = cellAt(at)?.index.get(at.card) ?? 0;
  });

  const stopOf = (target: Element): Stop | null => {
    const el = target.closest<HTMLElement>('[data-stop]');
    if (!el || !table.current?.contains(el)) return null;
    const [kind, lane, column, card] = JSON.parse(el.dataset.stop!) as [Stop['kind'], string | null, string | null, string | null];
    // A lane's heading belongs to every column: the one come from is kept.
    const over = (columns.find((c) => c.key === saved?.column) ?? columns[0])?.key ?? '';
    return { kind: card !== null && target.closest('[data-more]') ? 'more' : kind, column: column ?? over, lane: lane ?? undefined, card: card ?? undefined };
  };

  /** The same place in the next column that has one, that way. */
  const beside = (from: Stop, by: -1 | 1): Stop | null => {
    if (from.kind === 'lane') return null;
    if (from.kind === 'head') {
      const next = columns[columns.findIndex((c) => c.key === from.column) + by];
      return next ? { kind: 'head', column: next.key } : null;
    }
    const index = cellAt(from)?.index.get(from.card ?? '') ?? 0;
    for (let i = columns.findIndex((c) => c.key === from.column) + by; columns[i]; i += by) {
      const cell = { column: columns[i].key, lane: from.lane };
      const rows = cellAt(cell)?.rows ?? [];
      const plus: Stop = { kind: 'add', ...cell };
      if (from.kind === 'add' && stands(plus)) return plus;
      if (rows.length) return { kind: 'card', ...cell, card: cardKey(rows[Math.min(index, rows.length - 1)]) };
      if (stands(plus)) return plus;
    }
    return null;
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTableElement>) => {
    // A menu opened from a card is drawn elsewhere on the page, but its keys
    // still come through here (React's tree, not the page's).
    const from = stopOf(e.target as Element);
    // In a card's name field the keys are the field's.
    if (!from || e.defaultPrevented || e.nativeEvent.isComposing || e.altKey || (e.target as Element).closest('input')) return;
    const mod = e.ctrlKey || e.metaKey;
    const turn = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1;
    const sideways = e.key === 'ArrowLeft' || e.key === 'ArrowRight';
    const upright = e.key === 'ArrowUp' || e.key === 'ArrowDown';
    if (e.shiftKey && from.kind === 'head') {
      if (!moveColumn || !mod || !sideways) return;
      e.preventDefault();
      const i = movable.findIndex((c) => c.key === from.column);
      if (i < 0 || !movable[i + turn]) return;
      go(from);
      moveColumn(from.column, turn < 0 ? i - 1 : i + 2);
      return;
    }
    if (e.shiftKey) {
      if (!move || !mod || from.card === undefined || !(sideways || upright)) return;
      e.preventDefault();
      const row = rowOf(from, from.card);
      if (row === undefined) return;
      // The next column, or lane, that it may go to.
      const list = sideways ? columns : (lanes?.filter((l) => l.open) ?? []);
      for (let i = list.findIndex((x) => x.key === (sideways ? from.column : from.lane)) + turn; list[i]; i += turn) {
        const to = sideways ? { column: list[i].key, lane: from.lane } : { column: from.column, lane: list[i].key };
        if (placeIn(row, from.card, cellOnly(from), to) === null) continue;
        sent.current = { ...to, card: from.card };
        go({ kind: 'card', column: from.column, lane: from.lane, card: from.card });
        move.move(row, cellOnly(from), to);
        return;
      }
      return;
    }
    let to: Stop | null | undefined;
    if (sideways && !mod) to = beside(from, turn);
    else if (upright && !mod) {
      if (e.key === 'ArrowDown' && from.kind === 'card' && find(from)?.closest('[data-stop]')?.querySelector('[data-more]')) to = { ...from, kind: 'more' };
      else if (e.key === 'ArrowUp' && from.kind === 'more') to = { ...from, kind: 'card' };
      else {
        const list = down(from.column);
        to = list[list.findIndex((s) => stopId(s) === stopId(from)) + turn];
        // Into an open lane where this column has nothing: the first that has.
        if (from.kind === 'lane' && turn === 1 && (!to || to.kind === 'lane')) {
          to = columns.flatMap((c) => down(c.key)).find((s) => s.kind !== 'lane' && s.lane === from.lane) ?? to;
        }
      }
    } else if (e.key === 'Home' || e.key === 'End') {
      // The column's ends; with Ctrl/⌘ the board's.
      const lists = mod ? columns.map((c) => down(c.key).filter((s) => s.kind === 'card')).filter((l) => l.length) : [down(from.column).filter((s) => s.kind === 'card')];
      to = e.key === 'Home' ? lists[0]?.[0] : lists[lists.length - 1]?.slice(-1)[0];
    } else return;
    e.preventDefault();
    if (to) go(to);
  };

  /** Where it would stand in a cell; null too where it stands already, being
   *  in several: to be moved there would only take it from here. */
  const placeIn = (row: R, card: string, from: BoardCell, to: BoardCell) => (sameCell(from, to) || cellAt(to)?.index.has(card) ? null : (move?.place(row, from, to) ?? null));

  // ---- a card on its way ----

  const [taken, setTaken] = useState<Taken | null>(null);
  const [landing, setLanding] = useState<Landing | null>(null);
  const follow = useRef<((x: number, y: number) => void) | null>(null);
  const size = useRef({ width: 0, height: 0, x: 0, y: 0 });
  // Read by the drag, which outlives the render it began in.
  const latest = useRef({ move, columns, placeIn, rowOf, step, laned: !!lanes });
  latest.current = { move, columns, placeIn, rowOf, step, laned: !!lanes };
  // Drawn again under a pointer that holds still: it is over another place.
  const redrawn = useRef<(() => void) | null>(null);
  useLayoutEffect(() => redrawn.current?.(), [cells]);
  const lets = !!move || !!moveColumn;
  useEffect(() => (lets && table.current ? letHold(table.current) : undefined), [lets]);

  /** The cell under a point: anywhere in the column's strip, below its last
   *  card too, as far down as the board goes. */
  const cellUnder = (px: number, y: number): BoardCell | null => {
    const root = table.current!;
    const { columns, step } = latest.current;
    const box = root.getBoundingClientRect();
    const seen = root.parentElement!.getBoundingClientRect();
    // A finger at the screen's edge is past the board's, by the page's margin.
    if (px < seen.left - BESIDE || px > seen.right + BESIDE || y < box.top || y > box.bottom + BESIDE) return null;
    const shown = scrollParent(root)?.getBoundingClientRect();
    if (shown && (y < shown.top || y > shown.bottom)) return null;
    const x = Math.min(Math.max(px, seen.left), seen.right - 1);
    const column = columns[Math.floor((x - box.left) / step)]?.key;
    if (column === undefined) return null;
    if (!latest.current.laned) return { column };
    const row = [...root.querySelectorAll<HTMLElement>('tr[data-lane]')].find((tr) => {
      const r = tr.getBoundingClientRect();
      return y >= r.top && y < r.bottom;
    });
    return row ? { column, lane: row.dataset.lane } : null;
  };

  // ---- a column on its way ----

  const [shift, setShift] = useState<Shift | null>(null);
  const moveNow = useRef(moveColumn);
  moveNow.current = moveColumn;
  const dragColumn = (e: PointerEvent<HTMLTableElement>, column: string) => {
    let gap: number | null = null;
    dragFrom(e.nativeEvent, table.current!, {
      axis: 'x',
      held: (on) => setShift(on ? { column, gap } : null),
      start: () => setShift({ column, gap }),
      move: (x) => {
        // As they stand now: somebody else may have moved one meanwhile.
        const heads = [...table.current!.querySelectorAll<HTMLElement>('td[data-moves]')];
        const now = gapIndex(heads.map((h) => h.getBoundingClientRect()), x);
        const from = heads.findIndex((h) => h.dataset.moves === column);
        gap = from < 0 || now === from || now === from + 1 ? null : now;
        setShift((was) => (was?.column === column && was.gap === gap ? was : { column, gap }));
      },
      end: (dropped) => {
        setShift(null);
        if (dropped && gap !== null) moveNow.current?.(column, gap);
      },
    });
  };

  const onPointerDown = (e: PointerEvent<HTMLTableElement>) => {
    const target = e.target as HTMLElement;
    // The heading with what is beside it, but not its +.
    const head = moveColumn && target.closest<HTMLElement>('[data-head]');
    if (head && table.current?.contains(head)) {
      const button = target.closest('button');
      if (!button || button.dataset.stop === stopId({ kind: 'head', column: head.dataset.head! })) dragColumn(e, head.dataset.head!);
      return;
    }
    const from = move && stopOf(target);
    if (!from || from.card === undefined || target.closest('button, input')) return;
    const card = from.card;
    const cell = cellOnly(from);
    const box = target.closest('[data-stop]')!.getBoundingClientRect();
    const [dx, dy] = [e.clientX - box.left, e.clientY - box.top];
    let to: BoardCell | null = null;
    dragFrom(e.nativeEvent, table.current!, {
      axis: 'both',
      held: (on) => setTaken(on ? { card, from: cell, state: 'held' } : null),
      start: () => {
        size.current = { width: box.width, height: box.height, x: box.left, y: box.top };
        setTaken({ card, from: cell, state: 'carried' });
      },
      move: function over(x, y) {
        redrawn.current = () => over(x, y);
        Object.assign(size.current, { x: x - dx, y: y - dy });
        follow.current?.(x - dx, y - dy);
        const { placeIn, rowOf } = latest.current;
        const row = rowOf(cell, card);
        const under = row === undefined ? null : cellUnder(x, y);
        const gap = under && placeIn(row!, card, cell, under);
        to = gap === null ? null : under;
        const id = to && cellId(to);
        setLanding((was) => (was?.cell === id && was?.gap === gap ? was : to ? { cell: id!, gap: gap! } : null));
      },
      end: (dropped) => {
        redrawn.current = null;
        setTaken(null);
        setLanding(null);
        const row = latest.current.rowOf(cell, card);
        if (!dropped || !to || row === undefined) return;
        sent.current = { ...to, card };
        latest.current.move?.move(row, cell, to);
      },
    });
  };

  // ---- what is drawn ----

  const plus = (column: BoardColumn, lane?: BoardLane) => {
    const text = add?.label(column, lane) ?? null;
    if (text === null) return null;
    const id = stopId({ kind: 'add', column: column.key, lane: lane?.key });
    return (
      <Button data-stop={id} tabIndex={atId === id ? 0 : -1} emphasis="low" size={finger ? 'finger' : 'xs'} icon={<Plus />} label={text} onClick={() => add!.add({ column: column.key, lane: lane?.key })} />
    );
  };
  const { naming } = props;
  const named = naming && cells.find((c) => c.index.has(naming.card))?.id;
  const list = (column: BoardColumn, i: number, lane?: BoardLane) => {
    const cell = cellAt({ column: column.key, lane: lane?.key });
    if (!cell) return null;
    const here = at?.card !== undefined && sameCell(at, cell) ? at : null;
    const from = taken && sameCell(taken.from, cell) ? taken : null;
    const gap = landing?.cell === cell.id ? landing.gap : null;
    if (!cell.rows.length && gap === null) return null;
    let start = 0;
    return (
      <div role={cell.rows.length ? 'list' : undefined} aria-label={cell.rows.length ? (lane ? `${lane.label}, ${column.label}` : column.label) : undefined} className="flex min-w-0 flex-col gap-200">
        {cell.blocks.map((b, k) => {
          const begin = start;
          start += b.rows.length;
          const holds = (card?: string) => {
            const n = card === undefined ? undefined : cell.index.get(card);
            return n !== undefined && n >= begin && n < begin + b.rows.length;
          };
          // A gap between two blocks is the next one's; the last has the end.
          const mine = gap !== null && gap >= begin && (gap < start || k === cell.blocks.length - 1) ? gap - begin : null;
          return (
            <CardBlock
              key={b.id}
              rows={b.rows}
              column={column.key}
              lane={lane?.key}
              start={begin}
              total={cell.rows.length}
              shared={props}
              windowed={windowed}
              first={(k === 0 && i < FIRST) || !!b.cut}
              at={here && holds(here.card) ? here.card! : null}
              more={here?.kind === 'more'}
              taken={from && holds(from.card) ? from : null}
              naming={named === cell.id && holds(naming!.card) ? naming : undefined}
              gap={mine}
              room={lanes ? 0 : size.current.height}
              opened={opened}
              toggle={toggle}
            />
          );
        })}
        {gap !== null && cell.rows.length === 0 && <Place room={lanes ? 0 : size.current.height} />}
      </div>
    );
  };
  const headOf = (c: BoardColumn) => {
    const moves = !!moveColumn && !c.fixed;
    const id = stopId({ kind: 'head', column: c.key });
    return (
      <div data-head={moves ? c.key : undefined} className={headLook({ finger, moves })}>
        {columnMenu ? (
          <button type="button" data-stop={id} tabIndex={atId === id ? 0 : -1} title={c.label} aria-haspopup="menu" aria-description={columnMenu.label(c)} className={headButton({ finger, moves })} onClick={(e) => columnMenu.open(c.key, e.currentTarget)}>
            {c.heading}
          </button>
        ) : (
          <span title={c.label} className="flex min-w-0">
            {c.heading}
          </span>
        )}
        <Count of={c} />
        {!lanes && <span className="ml-auto flex shrink-0">{plus(c)}</span>}
      </div>
    );
  };
  const carriedRow = taken?.state === 'carried' ? rowOf(taken.from, taken.card) : undefined;
  return (
    <div className="flex min-w-0 flex-col gap-300">
      <div
        role="group"
        aria-label={label}
        className="overflow-x-auto"
        onFocus={(e) => {
          const stop = stopOf(e.target);
          if (!stop) return;
          held.current = e.target;
          inUse.current = stop.card;
          setSaved(stop);
        }}
        onBlur={(e) => {
          if (e.target.isConnected && !e.currentTarget.contains(e.relatedTarget)) {
            held.current = null;
            inUse.current = undefined;
          }
        }}
      >
        <table ref={table} role="presentation" width={columns.length * step} onKeyDown={onKeyDown} onPointerDown={onPointerDown} className="table-fixed border-collapse">
          <colgroup>
            {columns.map((c) => (
              <col key={c.key} width={step} />
            ))}
          </colgroup>
          <tbody>
            <tr>
              {columns.map((c, i) => (
                <td key={c.key} data-moves={moveColumn && !c.fixed ? c.key : undefined} className="relative p-0 pr-300 align-top">
                  {shift && shift.gap === i && <DropLine edge="left" />}
                  {/* After the last, with nothing behind it to stand before. */}
                  {shift && shift.gap === columns.length && i === columns.length - 1 && <DropLine edge="right" />}
                  <div className={columnLook({ over: landing?.cell === cellId({ column: c.key }), lifted: shift?.column === c.key })}>
                    {headOf(c)}
                    {!lanes && list(c, i)}
                  </div>
                </td>
              ))}
            </tr>
            {lanes?.map((l) => (
              <LaneRows key={l.key} lane={l} columns={columns} finger={finger} active={atId === stopId({ kind: 'lane', column: '', lane: l.key })} onToggle={onToggleLane}>
                {l.open &&
                  columns.map((c, i) => (
                    <td key={c.key} className="p-0 pr-300 align-top">
                      <div className={columnLook({ over: landing?.cell === cellId({ column: c.key, lane: l.key }), lifted: shift?.column === c.key })}>
                        {list(c, i, l)}
                        <span className="flex min-h-button-height-xs">{plus(c, l)}</span>
                      </div>
                    </td>
                  ))}
              </LaneRows>
            ))}
          </tbody>
        </table>
      </div>
      {hidden && (
        <div className="flex flex-wrap items-center gap-200 text-sm text-text-muted">
          <span className="min-w-0 break-words">{hidden.text}</span>
          {hidden.show && (
            <Button emphasis="low" size={finger ? 'finger' : 'sm'} onClick={hidden.show.onClick}>
              {hidden.show.text}
            </Button>
          )}
        </div>
      )}
      {carriedRow !== undefined && <Carried content={props.card(carriedRow)} finger={finger} size={size.current} follow={follow} />}
    </div>
  );
}

const cellOnly = ({ column, lane }: BoardCell): BoardCell => (lane === undefined ? { column } : { column, lane });

/** A lane: its heading over the whole board, staying in sight as the board
 *  scrolls sideways, and its cells under it. */
function LaneRows({ lane, columns, finger, active, onToggle, children }: { lane: BoardLane; columns: readonly BoardColumn[]; finger: boolean; active: boolean; onToggle?: (key: string) => void; children: ReactNode }) {
  return (
    <>
      <tr>
        <td colSpan={columns.length} className="p-0 pt-300 pb-100">
          <div className="sticky left-0 inline-flex max-w-popover-width items-center gap-200">
            {onToggle && (
              // Beside a long name it keeps its size.
              <span className="flex shrink-0">
                <Button
                  data-stop={stopId({ kind: 'lane', column: '', lane: lane.key })}
                  tabIndex={active ? 0 : -1}
                  emphasis="low"
                  size={finger ? 'finger' : 'xs'}
                  icon={<Arrow open={lane.open} />}
                  label={lane.toggleLabel}
                  aria-expanded={lane.open}
                  onClick={() => onToggle(lane.key)}
                />
              </span>
            )}
            <span title={lane.label} className="flex min-w-0">
              {lane.heading}
            </span>
            <Count of={lane} />
          </div>
        </td>
      </tr>
      {children && <tr data-lane={lane.key}>{children}</tr>}
    </>
  );
}

/** Where a card lands: a place of its own size. Between lanes a line, as a
 *  place would push the lanes below away from under the pointer (web/). */
function Place({ room }: { room: number }) {
  if (!room) return <div className="relative"><DropLine edge="top" /></div>;
  return (
    <div aria-hidden="true" data-landing="" className="rounded-lg border-(length:--border-width-hairline) border-dashed border-focus bg-primary-subtle">
      <svg width="1" height={Math.max(room - 2, 0)} className="block" />
    </div>
  );
}

type CardBlockProps<R> = {
  rows: readonly R[];
  column: string;
  lane?: string;
  /** How many of the cell's cards stand before it, and how many there are. */
  start: number;
  total: number;
  shared: BoardProps<R>;
  windowed: boolean;
  first: boolean;
  /** Its card in the tab order, and whether that is the card's second button. */
  at: string | null;
  more: boolean;
  taken: Taken | null;
  naming?: CardNaming & { card: string };
  gap: number | null;
  room: number;
  opened: ReadonlySet<string>;
  toggle: (card: string) => void;
};

function CardBlockOf<R>({ rows, column, lane, start, total, shared, windowed, first, at, more, taken, naming, gap, room, opened, toggle }: CardBlockProps<R>) {
  const { cardKey, card, onOpen, menu, current, finger = false } = shared;
  const { ref, drawn, height } = useNear(windowed, at !== null || taken !== null || gap !== null || !!naming, rows.length, finger ? CARD_GUESS.finger : CARD_GUESS.wide, first, true);
  if (!drawn) {
    return (
      <div ref={ref} aria-hidden="true">
        <svg width="1" height={height} className="block" />
      </div>
    );
  }
  return (
    <div ref={ref} className="flex min-w-0 flex-col gap-200">
      {rows.map((r, i) => {
        const key = cardKey(r);
        const drag: CardProps['drag'] = taken?.card !== key ? undefined : taken.state === 'held' ? 'held' : 'lifted';
        return (
          <div key={key} className="contents">
            {gap === i && room > 0 && <Place room={room} />}
            <div className="relative" role="listitem" aria-setsize={total} aria-posinset={start + i + 1} data-stop={stopId({ kind: 'card', column, lane, card: key })} data-in={lane}>
              <Card
                {...card(r)}
                finger={finger}
                naming={naming?.card === key ? naming : undefined}
                current={current === key}
                onOpen={onOpen && ((e) => onOpen(r, e))}
                menu={menu && { label: menu.label(r), open: (anchor) => menu.open(r, anchor) }}
                open={opened.has(key)}
                onToggle={() => toggle(key)}
                tab={at !== key ? 'none' : more ? 'more' : 'name'}
                drag={drag}
              />
              {/* Between lanes a line, on the card it goes before or after. */}
              {gap !== null && !room && (gap === i || (gap === rows.length && i === gap - 1)) && <DropLine edge={gap === i ? 'top' : 'bottom'} />}
            </div>
          </div>
        );
      })}
      {gap === rows.length && room > 0 && <Place room={room} />}
    </div>
  );
}
// Drawn again only when something of its own changed: a card on its way over
// forty columns must not draw five thousand.
const CardBlock = memo(CardBlockOf, (a, b) => {
  const { shared: x, more: moreA, room: roomA, ...restA } = a;
  const { shared: y, more: moreB, room: roomB, ...restB } = b;
  const same = Object.entries(restA).every(([k, v]) => Object.is(v, (restB as Record<string, unknown>)[k]));
  return (
    same &&
    (a.at === null || moreA === moreB) &&
    (a.gap === null || roomA === roomB) &&
    x.cardKey === y.cardKey &&
    x.card === y.card &&
    x.onOpen === y.onOpen &&
    x.menu === y.menu &&
    x.current === y.current &&
    x.finger === y.finger
  );
}) as typeof CardBlockOf;

/** The card under the pointer. Base UI places it, from a point that moves, so
 *  no position is written here. A tooltip, since it takes no focus. */
function Carried({ content, finger, size, follow }: { content: CardContent; finger: boolean; size: { width: number; x: number; y: number }; follow: { current: ((x: number, y: number) => void) | null } }) {
  const [at, setAt] = useState({ x: size.x, y: size.y });
  useLayoutEffect(() => {
    follow.current = (x, y) => setAt({ x, y });
    return () => {
      follow.current = null;
    };
  }, [follow]);
  const anchor = useMemo(() => ({ getBoundingClientRect: () => new DOMRect(at.x, at.y, 0, 0) }), [at]);
  return (
    <Tooltip.Root open>
      <Tooltip.Portal>
        <Tooltip.Positioner anchor={anchor} side="bottom" align="start" sideOffset={0} collisionAvoidance={{ side: 'none', align: 'none' }} className="pointer-events-none z-(--popover-layer)">
          <Tooltip.Popup data-carried="" aria-hidden="true">
            {/* As wide as it was: a table's width is a number, as the board's. */}
            <table role="presentation" width={size.width} className="table-fixed border-collapse">
              <tbody>
                <tr>
                  <td className="p-0">
                    <Card {...content} rest={undefined} finger={finger} tab="none" drag="carried" />
                  </td>
                </tr>
              </tbody>
            </table>
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
