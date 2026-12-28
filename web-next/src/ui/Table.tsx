import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { cva } from 'class-variance-authority';
import { gapIndex } from '../../../web/src/columnOrder';
import { Button } from './Button';
import { Checkbox } from './Checkbox';
import { DropLine } from './DropLine';
import { dragFrom } from './tableDrag';
import { LineEditor } from './ValueEditor';
import { useNear } from './near';
import { blocks, cellOn, LEAD, NAME, pairs, step, type At, type Block, type Line } from './tableGrid';

// The table of a database (spec 035, T007 and T008; plan R2, R4): headings,
// rows, groups with their own foot, a foot for the whole. From one set of
// props it draws two forms:
//
// - on a wide screen, a grid: one Tab stop, the arrow keys, Home and End move
//   between cells (with Ctrl/⌘ to the table's ends), Enter goes into a cell,
//   Escape back out of it. A cell with one control is pressed by Enter; with
//   several, Enter steps in and Tab goes through them.
// - `stacked`, on a phone: each row its name with its checkbox and ⋯, and the
//   properties under it two side by side (4A), one without a value left out.
//   Every control is 44px high and nothing scrolls sideways.
//
// `quiet` is the grid as a list (spec 036, T024): no headings and no foot, the
// values behind the names, each under the pointer said by its property.
// With `finger` it is a phone's: a row stays one line, and all of them scroll
// sideways together, so the values stay under each other (#906).
//
// Above 200 rows only the blocks of rows near the screen are drawn; the others
// are an empty space of the height they had. The block that holds the cell in
// focus stays, and so do the rows in `keep` (an open editor, a dragged row).
//
// Widths and heights are attributes (<col width>, <td height>), not styles: a
// column's width is stored data, and no token can hold every one.
//
// A foot's figure and a column's heading can be buttons (`calculate`,
// `columnMenu`; T033), a group has its menu (`groupMenu`), and `newGroup` ends
// the groups with a button for another (T032, T035).
//
// Columns are arranged and rows moved with the mouse, each with a way for the
// keyboard beside it (`arrange`, `moveRow`; T046, T048): a heading is dragged
// between the others or by its edge for another width, a row by its name. A
// line in the focus colour shows where it lands.
//
// Owns its look: no className or style from where it is used. Every string is
// the caller's, already translated.

export type TableColumn = {
  key: string;
  label: string;
  /** Its stored width in pixels; without one, a usual width. */
  width?: number;
  /** Numbers stand at the end, so their digits line up. */
  align?: 'start' | 'end';
};

/** A foot's figures by column key; the name column's is under NAME, the
 *  leading checkbox's under LEAD. */
export type TableFoot = Readonly<Record<string, ReactNode>>;
export { LEAD, NAME };

export type TableGroup<R> = {
  key: string;
  /** The group in words, for a screen reader. */
  label: string;
  /** What its header shows: a chip, usually. */
  heading: ReactNode;
  count: string;
  /** The count read out: "3 rows". */
  countLabel?: string;
  rows: readonly R[];
  open: boolean;
  /** Names the arrow: "Fold Doing". */
  toggleLabel: string;
  foot?: TableFoot;
};

export type RowName = {
  title: string;
  href: string;
  icon?: ReactNode;
  /** A sub-item's depth, indented on a wide screen. */
  depth?: number;
  /** "Part of Launch", above a sub-item's name on a phone. */
  partOf?: string;
  /** A row with rows under it folds them away on a wide screen: an arrow
   *  before the name, Space on its cell. */
  fold?: { open: boolean; label: string; toggle: () => void };
};

export type RowNaming = {
  row: string;
  /** Names the field: "Name". */
  label: string;
  value: string;
  onSave: (title: string) => void;
  onClose: () => void;
};

export type TableProps<R> = {
  /** The table's name. */
  label: string;
  nameLabel: string;
  nameWidth?: number;
  columns: readonly TableColumn[];
  /** The rows, or the groups that hold them. */
  rows?: readonly R[];
  groups?: readonly TableGroup<R>[];
  rowKey: (row: R) => string;
  name: (row: R) => RowName;
  /** A value; null when there is none. */
  cell: (row: R, column: string) => ReactNode;
  /** Whether a value wants a phone's full width. */
  long?: (row: R, column: string) => boolean;
  /** The checkbox that leads each row, before its name. */
  lead?: { heading: string; label: (row: R) => string; checked: (row: R) => boolean; onChange?: (row: R, checked: boolean) => void };
  /** A press on a name, before the browser follows the link. */
  onOpen?: (row: R, e: MouseEvent<HTMLAnchorElement>) => void;
  /** The row's menu: ⋯ on a phone; on a wide screen a right click, ⋯ under
   *  the pointer, or Shift+F10. `anchor` is what it opens at. */
  menu?: { label: (row: R) => string; open: (row: R, anchor: HTMLElement) => void };
  /** The row whose name is a field: a new row, or Rename. In the first of its
   *  copies when groups show it more than once. */
  naming?: RowNaming;
  onToggleGroup?: (key: string) => void;
  /** + New in a group; null where a row cannot be given the group's value. */
  addToGroup?: { text: string; label: (group: TableGroup<R>) => string | null; add: (key: string) => void };
  /** The group's menu: the ⋯ in its header, a right click on it, or
   *  Shift+F10. `anchor` is what it opens at. */
  groupMenu?: { label: (group: TableGroup<R>) => string; open: (key: string, anchor: HTMLElement) => void };
  /** After the last group: a button that starts another. */
  newGroup?: { text: string; open: (anchor: HTMLElement) => void };
  foot?: TableFoot;
  /** Makes each figure of a foot a button that chooses its calculation.
   *  `label` names it ("Calculate Due"); `text` is what a column without a
   *  figure says under the pointer. On a phone the line of figures is one
   *  button, for every column: `open` gets null. */
  calculate?: { text: string; hint: string; label: (column: string) => string; open: (column: string | null, anchor: HTMLElement) => void };
  /** A column's menu, from its heading. */
  columnMenu?: { label: (column: string) => string; open: (column: string, anchor: HTMLElement) => void };
  /** Moving and sizing the columns. */
  arrange?: {
    /** Into the gap before the column at `gap`; `columns.length`: the end. */
    move: (key: string, gap: number) => void;
    /** Widths to keep, by column key (the name's under NAME); null: the usual
     *  one again. */
    resize: (widths: Readonly<Record<string, number | null>>) => void;
    /** What a heading's edge does, under the pointer. */
    hint: string;
  };
  /** Moving a row, by its name with the mouse or with Ctrl/⌘+Shift+↑/↓. Group
   *  keys as in `groups`, '' without them; a gap counts among the rows drawn
   *  in that group. */
  moveRow?: {
    /** Before the first gap is asked for. */
    start: (row: string) => void;
    /** Whether the row can land there; where it cannot, no line shows. */
    can: (row: string, from: string, to: string, gap: number) => boolean;
    move: (row: string, from: string, to: string, gap: number) => void;
    step: (row: string, from: string, by: -1 | 1) => void;
  };
  /** Rows can have rows under them (`depth` and `fold` of a name). */
  tree?: boolean;
  /** A + after the last heading: another column. Not where rows are stacked. */
  addColumn?: { label: string; open: (anchor: HTMLElement) => void };
  /** In place of the rows when there are none. */
  empty: ReactNode;
  stacked?: boolean;
  /** A list: the rows without headings, foot or anything that arranges the
   *  columns. */
  quiet?: boolean;
  /** Quiet, on a phone: controls of 44px, ⋯ on each row. */
  finger?: boolean;
  /** On a phone, where the page around it already leaves the margins: the rows
   *  start where its text does. */
  flush?: boolean;
  /** Rows that stay drawn wherever the screen is. */
  keep?: readonly string[];
  /** The row that is open beside the table: tinted, and marked as current.
   *  Several keys when a tree shows it in several places. */
  openRow?: string | readonly string[];
};

const WINDOW_ABOVE = 200;
const BLOCK = 50;
// Used only until a block has been drawn and measured.
const ROW_GUESS = { wide: 37, finger: 45, stacked: 150 };
const LEAD_WIDTH = { wide: 32, finger: 52 };
const ADD_WIDTH = 40;
// A finger's leaves the first value in sight at 390px.
const NAME_WIDTH = { wide: 280, finger: 224 };
const COLUMN_WIDTH = 160;
const NARROWEST = 64; // web/'s
const WIDTH_STEP = 16;

// A control hidden from a screen reader is the mouse's: the keyboard has
// another way to what it does.
const CONTROLS = 'a[href], button:not([disabled]):not([aria-hidden=true]), input:not([aria-hidden=true]):not([disabled]), select, textarea, [contenteditable=true], [role=checkbox]:not([data-disabled])';
const REACHED = `${CONTROLS}, [tabindex="0"]`;
const controlsIn = (cell: Element) => [...cell.querySelectorAll<HTMLElement>(CONTROLS)];
/** Where the arrow keys belong to the text or the list, not to the table. */
const takesArrows = (el: Element) => !!el.closest('input:not([type=checkbox]), textarea, select, [contenteditable=true], [role=combobox], [role=listbox]');

const ring = 'focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus';
const line = 'border-b-(length:--border-width-hairline) border-border-default';
const cellBox = cva('flex min-w-0 items-center', {
  variants: { align: { start: 'justify-start', center: 'justify-center', end: 'justify-end' }, finger: { true: 'h-button-height-finger', false: 'h-button-height-xs' } },
  defaultVariants: { finger: false },
});
const cellLook = cva(ring, {
  variants: { finger: { true: 'px-50', false: 'px-200 py-150' }, span: { true: '', false: line } },
});
// A list on a phone starts where the page's margin does, or the document's.
const scroller = cva('overflow-x-auto', { variants: { form: { wide: 'p-50', finger: 'px-200 py-50', flush: 'py-50' } } });

// Where a row that is moved lands: a line over the whole row, above or below it
// (ui/DropLine's look, which an element inside a table row cannot be).
const landing =
  'relative data-drop-above:*:before:pointer-events-none data-drop-above:*:before:absolute data-drop-above:*:before:inset-x-0 data-drop-above:*:before:top-0 data-drop-above:*:before:h-editor-drop-line-width data-drop-above:*:before:rounded-full data-drop-above:*:before:bg-focus data-drop-below:*:after:pointer-events-none data-drop-below:*:after:absolute data-drop-below:*:after:inset-x-0 data-drop-below:*:after:bottom-0 data-drop-below:*:after:h-editor-drop-line-width data-drop-below:*:after:rounded-full data-drop-below:*:after:bg-focus';

const emptyLook = cva('py-300 text-sm text-text-muted', { variants: { form: { grid: 'px-200', stacked: 'px-400', flush: '' } } });

const lineId = {
  head: 'head',
  foot: 'foot',
  group: (g: string) => `group ${g}`,
  row: (g: string, r: string) => `row ${g} ${r}`,
  groupFoot: (g: string) => `foot ${g}`,
  newGroup: 'new group',
};

const Arrow = ({ open }: { open: boolean }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className="size-button-icon-size-md text-text-muted">
    <path d={open ? 'M6 9l6 6 6-6' : 'M9 6l6 6-6 6'} />
  </svg>
);
const Plus = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className="size-button-icon-size-sm">
    <path d="M12 5v14M5 12h14" />
  </svg>
);
const Dots = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="size-button-icon-size-md text-text-muted">
    <circle cx="5" cy="12" r="2" />
    <circle cx="12" cy="12" r="2" />
    <circle cx="19" cy="12" r="2" />
  </svg>
);

/** The table without groups is one group with no header. */
type Part<R> = { key: string; group?: TableGroup<R>; rows: readonly R[]; blocks: Block<R>[] };

function useParts<R>({ rows, groups, rowKey, keep }: TableProps<R>, focused: { readonly current: string | undefined }): Part<R>[] {
  // What each part's blocks were, so a row keeps its block.
  const before = useRef(new Map<string, Block<R>[]>());
  return useMemo(() => {
    const part = (key: string, shown: readonly R[], group?: TableGroup<R>) => ({ key, group, rows: shown, blocks: blocks(shown, BLOCK, rowKey, before.current.get(key), [...(keep ?? []), ...(focused.current ? [focused.current] : [])]) });
    const parts = groups ? groups.map((g) => part(g.key, g.open ? g.rows : [], g)) : [part('', rows ?? [])];
    before.current = new Map(parts.map((p) => [p.key, p.blocks]));
    return parts;
    // rowKey is the caller's function and may be new on each of its renders;
    // keep and the focus only say which piece of a cut block stays.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, groups]);
}

export function Table<R>(props: TableProps<R>) {
  const focused = useRef<string>();
  const parts = useParts(props, focused);
  const none = props.groups ? props.groups.length === 0 : parts[0].rows.length === 0;
  // A group's header and foot are lines to draw as well.
  const windowed = parts.reduce((n, p) => n + p.rows.length + (p.group ? 2 : 0), 0) > WINDOW_ABOVE;
  return (
    <div
      onFocus={(e) => (focused.current = e.target.closest<HTMLElement>('[data-row]')?.dataset.row)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) focused.current = undefined;
      }}
    >
      {props.stacked ? <Stacked {...props} parts={parts} windowed={windowed} /> : <Grid {...props} parts={parts} windowed={windowed} />}
      {none && (
        <div className={props.stacked || props.finger ? undefined : 'px-50'}>
          <p className={emptyLook({ form: !props.stacked && !props.finger ? 'grid' : props.flush ? 'flush' : 'stacked' })}>{props.empty}</p>
        </div>
      )}
    </div>
  );
}

type FormProps<R> =
  TableProps<R> & { parts: Part<R>[]; windowed: boolean };

/** The part that draws the name's field: the first that shows the row. */
function namingPart<R>({ parts, naming, rowKey }: FormProps<R>): string | undefined {
  return naming && parts.find((p) => p.rows.some((r) => rowKey(r) === naming.row))?.key;
}

// ---- What is out of sight is not drawn (R4) ----

/** A whole group that is not near: nothing of it is drawn, not even its
 *  header, until it comes near; from then on its rows come and go by
 *  themselves. A formula can make a thousand groups (T038). */
function Arriving({ windowed, held, first, height, cells, children }: { windowed: boolean; held: boolean; first: boolean; height: number; cells?: number; children: () => ReactNode }) {
  const { ref, drawn } = useNear(windowed, held, 1, height, first);
  // Also one drawn only while it was held: the focus is in it when that ends.
  const was = useRef(false);
  if (drawn) was.current = true;
  if (was.current) return children();
  return cells ? (
    <tbody ref={ref}>
      <tr aria-hidden="true">
        <td colSpan={cells} height={height} />
      </tr>
    </tbody>
  ) : (
    <div ref={ref} aria-hidden="true">
      <svg width="1" height={height} className="block" />
    </div>
  );
}
/** How high a group is before it was ever drawn: its rows, if they show, its
 *  header and its foot. */
const guessOf = <R,>(p: Part<R>, guess: number) => (p.rows.length + 1 + (p.group?.foot ? 1 : 0)) * guess;

// ---- The grid ----

function Grid<R>(props: FormProps<R>) {
  const { label, nameLabel, nameWidth, columns, parts, windowed, rowKey, lead, foot, keep, menu, groupMenu, columnMenu, addColumn, newGroup } = props;
  const { arrange, moveRow, quiet = false, finger = false } = props;
  const size = finger ? 'finger' : 'wide';
  const adds = !!newGroup;
  const table = useRef<HTMLTableElement>(null);
  const before = lead ? 1 : 0; // cells before the name
  const cells = before + 1 + columns.length;
  const more = addColumn ? 1 : 0; // the + after the headings: a cell of theirs alone

  // Every line in order, and which rows are behind the row lines.
  const { lines, at: indexOf, rowOf, starts } = useMemo(() => {
    const lines: Line[] = [];
    const rowOf = new Map<string, R>();
    const starts: number[] = [];
    parts.forEach((p, i) => {
      if (p.group) lines.push({ id: lineId.group(p.key), cells: 1 });
      // Under the first group's header, as the mockup has it.
      if (i === 0 && !quiet) lines.push({ id: lineId.head, cells: cells + more });
      starts.push(lines.length);
      for (const r of p.rows) {
        const id = lineId.row(p.key, rowKey(r));
        lines.push({ id, cells });
        rowOf.set(id, r);
      }
      if (p.group?.open && p.group.foot) lines.push({ id: lineId.groupFoot(p.key), cells });
    });
    if (parts.length === 0 && !quiet) lines.push({ id: lineId.head, cells: cells + more });
    if (adds) lines.push({ id: lineId.newGroup, cells: 1 });
    if (foot) lines.push({ id: lineId.foot, cells });
    const index = new Map(lines.map((l, i) => [l.id, i]));
    return { lines, at: (id: string) => index.get(id) ?? -1, rowOf, starts };
    // rowKey is the caller's function and new on each of its renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parts, cells, more, foot, adds, quiet]);

  // The one cell in the tab order.
  const [saved, setSaved] = useState<At | null>(null);
  // When its row is gone, the line that took its place.
  const lastIndex = useRef(0);
  // A list without rows has no line at all: nothing of it can be in use.
  const bare = lines.length === 0;
  const at = saved && indexOf(saved.line) >= 0 ? saved : { line: bare ? '' : lines[Math.min(lastIndex.current, lines.length - 1)].id, cell: saved?.cell ?? 0 };
  const activeCell = bare ? 0 : cellOn(lines[indexOf(at.line)], at.cell);
  const find = (to: At) => {
    const l = lines[indexOf(to.line)];
    const all = table.current?.querySelectorAll<HTMLElement>('[data-line]') ?? [];
    return l && [...all].find((c) => c.dataset.line === to.line && Number(c.dataset.cell) === cellOn(l, to.cell));
  };
  const wanted = useRef<At | null>(null);
  const held = useRef<HTMLElement | null>(null);
  const go = (to: At) => {
    // Remembered with its column first, so focus (below) keeps it.
    wanted.current = to;
    setSaved(to);
  };
  useLayoutEffect(() => {
    // The row's block is drawn by now: it holds the cell in the tab order.
    const to = wanted.current;
    wanted.current = null;
    if (to) find(to)?.focus();
    // Drawing took the focus: the row in use was deleted, or changed places. It
    // goes back there, or to the cell in the tab order, not to the top of the
    // page. Nothing scrolls: the reader may be elsewhere in the table.
    else if (held.current && document.activeElement === document.body) {
      const back = held.current.isConnected ? held.current : find(at);
      held.current = null;
      back?.focus({ preventScroll: true });
    } else if (held.current && !held.current.isConnected) held.current = null;
    // The line that took its place is the one in use from here on, wherever
    // later rows push it.
    if (saved && indexOf(saved.line) < 0) setSaved(bare ? null : at);
    lastIndex.current = Math.max(0, indexOf(at.line));
  });

  // One Tab stop: what is inside a cell is reached through the cell. Cells
  // draw what they like, so their controls are taken out of the tab order
  // here, as they arrive.
  useLayoutEffect(() => {
    const el = table.current;
    if (!el) return;
    const quiet = (from: Element) => {
      for (const c of from.querySelectorAll<HTMLElement>(REACHED)) still(c);
    };
    const still = (c: HTMLElement) => {
      if (c.dataset.line === undefined && c.tabIndex !== -1) c.tabIndex = -1;
    };
    quiet(el);
    const seen = new MutationObserver((changes) => {
      // Only what arrived: ninety groups arrive in the table one by one, and
      // looking through all of it for each took half a second (T038).
      for (const c of changes) {
        for (const n of c.type === 'attributes' ? [c.target] : c.addedNodes) {
          if (!(n instanceof HTMLElement)) continue;
          if (n.matches(REACHED)) still(n);
          if (c.type !== 'attributes') quiet(n);
        }
      }
    });
    seen.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ['tabindex', 'href', 'disabled'] });
    return () => seen.disconnect();
  }, []);

  /** What a right click or Shift+F10 opens on a cell: its row's menu, its
   *  group's or its column's. */
  const menuOf = (cell: HTMLElement): (() => void) | undefined => {
    const row = rowOf.get(cell.dataset.line!);
    if (row !== undefined) return menu && (() => menu.open(row, cell));
    const group = groupMenu && parts.find((p) => p.group && lineId.group(p.key) === cell.dataset.line);
    if (group) return () => groupMenu.open(group.key, cell);
    if (!columnMenu || cell.dataset.line !== lineId.head) return undefined;
    const at = Number(cell.dataset.cell);
    const column = lead && at === 0 ? LEAD : columns[at - before - 1]?.key;
    return column ? () => columnMenu.open(column, cell) : undefined;
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTableElement>) => {
    const target = e.target as HTMLElement;
    const cell = target.closest<HTMLElement>('[data-line]');
    // A menu or a picker opened from a cell is drawn elsewhere on the page,
    // but its keys still come through here (React's tree, not the page's).
    if (!cell || !table.current?.contains(cell) || e.defaultPrevented || e.nativeEvent.isComposing) return;
    const inside = target !== cell;
    if (inside) {
      if (e.key === 'Escape') {
        e.preventDefault();
        cell.focus();
        return;
      }
      if (e.key === 'Tab') {
        const all = controlsIn(cell);
        const next = all[all.indexOf(target) + (e.shiftKey ? -1 : 1)];
        if (next) {
          e.preventDefault();
          next.focus();
        }
        return;
      }
      if (e.key === 'Enter' || e.key === ' ' || takesArrows(target)) return;
    }
    if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
      const show = menuOf(cell);
      if (!show) return;
      e.preventDefault();
      show();
      return;
    }
    const rowAt = cell.closest<HTMLElement>('[data-row]');
    if (e.key === ' ' && rowAt && Number(cell.dataset.cell) === before) {
      const fold = props.name(rowOf.get(cell.dataset.line!)!).fold;
      if (fold) {
        e.preventDefault();
        fold.toggle();
        return;
      }
    }
    if (e.key === 'Enter' || e.key === ' ') {
      const all = controlsIn(cell);
      if (all.length === 0) return;
      e.preventDefault();
      if (all.length === 1 && !takesArrows(all[0])) {
        // Space ticks a box and presses a button; a link takes Enter only.
        if (e.key === ' ' && all[0] instanceof HTMLAnchorElement) return;
        // Ctrl/⌘+Enter on a name opens a tab, as Ctrl/⌘+click does.
        all[0].dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: e.ctrlKey, metaKey: e.metaKey }));
      } else all[0].focus();
      return;
    }
    if (moveRow && rowAt && e.shiftKey && !e.altKey && (e.ctrlKey || e.metaKey) && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      moveRow.step(rowAt.dataset.row!, rowAt.dataset.in!, e.key === 'ArrowUp' ? -1 : 1);
      return;
    }
    const heading = cell.dataset.column;
    if (arrange && heading && e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault();
      // Kept while the key is held; stored when it is let go (onKeyUp).
      setSizing(sized(sizing, heading, (now) => now + (e.key === 'ArrowLeft' ? -WIDTH_STEP : WIDTH_STEP)));
      return;
    }
    if (e.altKey || e.shiftKey) return;
    const from = cell.dataset.line === at.line ? at : { line: cell.dataset.line!, cell: Number(cell.dataset.cell) };
    const to = step(lines, from, e.key, e.ctrlKey || e.metaKey, indexOf);
    if (to) {
      e.preventDefault();
      go(to);
    }
  };

  // The widths while an edge is dragged or a key is held.
  const [sizing, setSizing] = useState<Readonly<Record<string, number>> | null>(null);
  const drawnWidth = (key: string) => [...(table.current?.querySelectorAll<HTMLElement>('th[data-column]') ?? [])].find((h) => h.dataset.column === key)?.getBoundingClientRect().width ?? 0;
  /** The name's column gives way to a wider neighbour as long as it has no
   *  width of its own: the edge would not follow the pointer. So it gets the
   *  one it is drawn with. */
  const sized = (from: Readonly<Record<string, number>> | null, key: string, width: (now: number) => number) => {
    const base = from ?? (nameWidth ? {} : { [NAME]: Math.round(drawnWidth(NAME)) });
    return { ...base, [key]: Math.max(NARROWEST, Math.round(width(base[key] ?? drawnWidth(key)))) };
  };
  const keepSizes = () => {
    if (!sizing) return;
    setSizing(null);
    arrange?.resize(sizing);
  };
  const resizeFrom = (e: PointerEvent, key: string) => {
    e.stopPropagation();
    const [from, x0] = [drawnWidth(key), e.clientX];
    let now: Readonly<Record<string, number>> | null = null;
    dragFrom(e.nativeEvent, table.current!, {
      axis: 'x',
      start: () => (now = sized(null, key, () => from)),
      move: (x) => setSizing((now = { ...now, [key]: Math.max(NARROWEST, Math.round(from + x - x0)) })),
      end: (dropped) => {
        setSizing(null);
        if (dropped && now) arrange?.resize(now);
      },
    });
  };

  // The name column takes what is left; when its width was set, the cell under
  // the + does, or the last column where there is none.
  const ownName = sizing?.[NAME] ?? nameWidth;
  const widths = [...(lead ? [LEAD_WIDTH[size]] : []), ownName ?? NAME_WIDTH[size], ...columns.map((c) => sizing?.[c.key] ?? c.width ?? COLUMN_WIDTH)];
  if (more) widths.push(ADD_WIDTH);
  const loose = ownName && widths.length > before + 1 ? widths.length - 1 : before;

  // A heading on its way: the gap it would go into, null where it is.
  const [carried, setCarried] = useState<{ key: string; gap: number | null } | null>(null);
  const carryColumn = (e: PointerEvent, key: string) => {
    let gap: number | null = null;
    dragFrom(e.nativeEvent, table.current!, {
      axis: 'x',
      start: () => setCarried({ key, gap }),
      move: (x) => {
        const heads = [...table.current!.querySelectorAll<HTMLElement>('th[data-column]')].filter((h) => h.dataset.column !== NAME);
        const now = gapIndex(heads.map((h) => h.getBoundingClientRect()), x);
        const from = heads.findIndex((h) => h.dataset.column === key);
        gap = now === from || now === from + 1 ? null : now;
        setCarried({ key, gap });
      },
      end: (dropped) => {
        setCarried(null);
        if (dropped && gap !== null) arrange?.move(key, gap);
      },
    });
  };

  // A row on its way. What it is drawn over is marked on the lines themselves:
  // through the props every move of the pointer would draw the table again.
  // Drawn again under a pointer that holds still (its sort stepped aside): the
  // place it is over is another one.
  const redrawn = useRef<(() => void) | null>(null);
  useLayoutEffect(() => redrawn.current?.(), [parts]);
  const latest = useRef({ parts, moveRow, rowKey });
  latest.current = { parts, moveRow, rowKey };
  const carryRow = (e: PointerEvent, row: string, from: string) => {
    const root = table.current!;
    let to: { group: string; gap: number } | null = null;
    const clear = () => {
      for (const tr of root.querySelectorAll<HTMLElement>('[data-lifted], [data-drop-above], [data-drop-below]')) for (const mark of ['lifted', 'dropAbove', 'dropBelow']) delete tr.dataset[mark];
    };
    dragFrom(e.nativeEvent, root, {
      axis: 'y',
      start: () => latest.current.moveRow?.start(row),
      move: function at(x, y) {
        redrawn.current = () => at(x, y);
        clear();
        to = null;
        const { parts, moveRow, rowKey } = latest.current;
        const all = [...root.querySelectorAll<HTMLElement>('tr[data-in]')];
        for (const tr of all) if (tr.dataset.row === row && tr.dataset.in === from) tr.dataset.lifted = '';
        const over = all.filter((tr) => tr.getBoundingClientRect().top <= y).pop() ?? all[0];
        const part = parts.find((p) => p.key === over?.dataset.in);
        if (!over || !part || !moveRow) return;
        const box = over.getBoundingClientRect();
        const index = over.dataset.row === undefined ? -1 : part.rows.findIndex((r) => rowKey(r) === over.dataset.row);
        const below = y >= (box.top + box.bottom) / 2;
        // A group's header is above its first row, its foot below its last.
        const gap = index >= 0 ? index + (below ? 1 : 0) : over.dataset.foot === undefined ? 0 : part.rows.length;
        if (!moveRow.can(row, from, part.key, gap)) return;
        to = { group: part.key, gap };
        if (index >= 0 && !below) over.dataset.dropAbove = '';
        else if (index >= 0 || over.dataset.foot === undefined) over.dataset.dropBelow = '';
        else over.dataset.dropAbove = '';
      },
      end: (dropped) => {
        redrawn.current = null;
        clear();
        if (dropped && to) latest.current.moveRow?.move(row, from, to.group, to.gap);
      },
    });
  };

  const onPointerDown = (e: PointerEvent<HTMLTableElement>) => {
    const target = e.target as HTMLElement;
    const cell = target.closest<HTMLElement>('[data-line]');
    if (!cell || !table.current?.contains(cell)) return;
    const column = cell.dataset.column;
    if (column) {
      if (target.closest('[data-edge]')) resizeFrom(e, column);
      else if (arrange && column !== NAME) carryColumn(e, column);
      return;
    }
    const tr = cell.closest<HTMLElement>('[data-row]');
    // By its name; not from the field that renames it, where a drag selects.
    if (moveRow && tr && Number(cell.dataset.cell) === before && !takesArrows(target)) carryRow(e, tr.dataset.row!, tr.dataset.in!);
  };

  const shared: Shared<R> = { ...props, cells: cells + more };
  const active = (id: string) => (at.line === id ? activeCell : null);
  const named = namingPart(props);
  // Twice sets the usual width again.
  const edge = (key: string) => arrange && <span data-edge="" aria-hidden="true" title={arrange.hint} className="absolute inset-y-0 right-0 w-200 cursor-col-resize border-r-(length:--focus-width) border-transparent hover:border-focus pointer-coarse:hidden" onDoubleClick={() => arrange.resize({ [key]: null })} />;
  const dropAt = (i: number) => carried && (carried.gap === i ? <DropLine edge="left" /> : carried.gap === columns.length && i === columns.length - 1 ? <DropLine edge="right" /> : null);
  const head = (
    <tr aria-rowindex={indexOf(lineId.head) + 1}>
      {lead && (
        <Cell line={lineId.head} cell={0} active={active(lineId.head)} heading name={lead.heading}>
          {/* No word fits: its button is there for the keyboard, a right
              click and whoever points at it. */}
          {columnMenu && <button type="button" title={columnMenu.label(LEAD)} aria-label={columnMenu.label(LEAD)} aria-haspopup="menu" className={figureLook({ align: 'center' })} onClick={(e) => columnMenu.open(LEAD, e.currentTarget.closest<HTMLElement>('[data-line]')!)} />}
        </Cell>
      )}
      <Cell line={lineId.head} cell={before} active={active(lineId.head)} heading column={NAME} extra={edge(NAME)}>
        <span className="truncate">{nameLabel}</span>
      </Cell>
      {columns.map((c, i) => (
        <Cell key={c.key} line={lineId.head} cell={before + 1 + i} active={active(lineId.head)} align={c.align} heading column={c.key} carried={carried?.key === c.key} extra={<>{dropAt(i)}{edge(c.key)}</>}>
          {columnMenu ? (
            <button type="button" title={c.label} aria-haspopup="menu" aria-description={columnMenu.label(c.key)} className={headButton({ align: c.align })} onClick={(e) => columnMenu.open(c.key, e.currentTarget.closest<HTMLElement>('[data-line]')!)}>
              <span className="truncate">{c.label}</span>
            </button>
          ) : (
            <span title={c.label} className="truncate">
              {c.label}
            </span>
          )}
        </Cell>
      ))}
      {addColumn && (
        <Cell line={lineId.head} cell={cells} active={active(lineId.head)} heading name={addColumn.label}>
          <Button emphasis="low" size="xs" icon={<Plus />} label={addColumn.label} aria-haspopup="dialog" onClick={(e) => addColumn.open(e.currentTarget)} />
        </Cell>
      )}
    </tr>
  );

  return (
    <div className={scroller({ form: !finger ? 'wide' : props.flush ? 'flush' : 'finger' })}>
      <table
        ref={table}
        hidden={bare}
        role={props.tree ? 'treegrid' : 'grid'}
        aria-label={label}
        aria-rowcount={lines.length}
        width={widths.reduce((a, b) => a + b, 0)}
        className="min-w-full table-fixed border-separate border-spacing-0"
        onKeyDown={onKeyDown}
        onKeyUp={keepSizes}
        onPointerDown={onPointerDown}
        onDragStart={(e) => moveRow && e.preventDefault()}
        onFocus={(e) => {
          const cell = (e.target as HTMLElement).closest<HTMLElement>('[data-line]');
          if (!cell || !table.current?.contains(cell)) return;
          held.current = e.target as HTMLElement;
          const next = { line: cell.dataset.line!, cell: Number(cell.dataset.cell) };
          if (next.line !== at.line || next.cell !== activeCell) setSaved(next);
        }}
        onBlur={(e) => {
          keepSizes();
          if (e.target.isConnected) held.current = null;
        }}
        onContextMenu={(e) => {
          const cell = (e.target as HTMLElement).closest<HTMLElement>('[data-line]');
          const show = cell && table.current?.contains(cell) ? menuOf(cell) : undefined;
          // Text or a link's own menu stays the browser's where there is no other.
          if (!show) return;
          e.preventDefault();
          show();
        }}
      >
        <colgroup>
          {widths.map((w, i) => (
            <col key={i} width={i === loose ? undefined : w} />
          ))}
        </colgroup>
        {!quiet && (parts.length === 0 || !parts[0].group) && <thead>{head}</thead>}
        {parts.map((p, i) => (
          <Arriving
            key={p.key}
            windowed={windowed && !!p.group}
            held={[lineId.group(p.key), lineId.groupFoot(p.key)].includes(at.line) || p.rows.some((r) => lineId.row(p.key, rowKey(r)) === at.line || keep?.includes(rowKey(r))) || named === p.key}
            first={starts[i] < BLOCK}
            height={guessOf(p, ROW_GUESS[size])}
            cells={cells + more}
          >
            {() => (
              <GridPart part={p} shared={shared} start={starts[i]} windowed={windowed} first={i === 0} at={at.line} cell={activeCell} keep={keep} naming={named === p.key ? props.naming : undefined} head={i === 0 && p.group && !quiet ? head : null} headerIndex={indexOf(lineId.group(p.key)) + 1} />
            )}
          </Arriving>
        ))}
        {newGroup && (
          <tbody>
            <tr aria-rowindex={indexOf(lineId.newGroup) + 1}>
              <Cell line={lineId.newGroup} cell={0} active={active(lineId.newGroup)} span={cells + more} finger={finger}>
                <Button emphasis="low" size={finger ? 'finger' : 'xs'} icon={<Plus />} aria-haspopup="dialog" onClick={(e) => newGroup.open(e.currentTarget)}>
                  {newGroup.text}
                </Button>
              </Cell>
            </tr>
          </tbody>
        )}
        {foot && (
          <tfoot>
            <FootRow id={lineId.foot} index={indexOf(lineId.foot) + 1} foot={foot} shared={shared} active={active(lineId.foot)} top />
          </tfoot>
        )}
      </table>
    </div>
  );
}

const headButton = cva(`flex min-h-button-height-xs w-full min-w-0 cursor-pointer items-center rounded-sm hover:text-text-default hover:underline ${ring}`, { variants: { align: { start: 'justify-start', end: 'justify-end' } }, defaultVariants: { align: 'start' } });

type Shared<R> =
  TableProps<R> & { cells: number };

function Cell({ line: id, cell, active, align = 'start', heading, name, span, column, carried, extra, finger = false, quiet, children }: { line: string; cell: number; active: number | null; align?: 'start' | 'end'; heading?: boolean; name?: string; span?: number; column?: string; carried?: boolean; extra?: ReactNode; finger?: boolean; /** A list's value: its property's name, which no heading says. */ quiet?: string; children: ReactNode }) {
  const place = { 'data-line': id, 'data-cell': cell, tabIndex: active === cell ? 0 : -1, colSpan: span };
  const box = <div className={cellBox({ align, finger })}>{children}</div>;
  if (heading) {
    return (
      <th {...place} scope="col" aria-label={name} data-column={column} data-carried={carried || undefined} className={`relative px-200 py-100 text-left text-xs font-sans text-text-muted data-carried:bg-primary-subtle ${line} ${ring}`}>
        {box}
        {extra}
      </th>
    );
  }
  return (
    <td {...place} title={quiet} className={cellLook({ finger, span: !!span })}>
      {box}
    </td>
  );
}

/** aria-label is ignored on a plain span: as an image the count is read as
 *  "3 rows", not "3" (as web/'s RowGroupHeader). */
const Count = ({ group }: { group: { count: string; countLabel?: string } }) => (
  <span role={group.countLabel ? 'img' : undefined} aria-label={group.countLabel} className="shrink-0 text-sm text-text-muted">
    {group.count}
  </span>
);

function GridPart<R>({ part, shared, start, windowed, first, at, cell, keep, naming, head, headerIndex }: {
  part: Part<R>;
  shared: Shared<R>;
  start: number;
  windowed: boolean;
  first: boolean;
  at: string;
  cell: number;
  keep?: readonly string[];
  naming?: RowNaming;
  head: ReactNode;
  headerIndex: number;
}) {
  const g = part.group;
  const { onToggleGroup, addToGroup, groupMenu, rowKey, finger } = shared;
  const size = finger ? 'finger' : 'xs';
  const add = g && addToGroup?.label(g);
  const own = (id: string) => (at === id ? cell : null);
  const open = typeof shared.openRow === 'string' ? [shared.openRow] : shared.openRow ?? [];
  return (
    <>
      {g && (
        <tbody>
          <tr aria-rowindex={headerIndex} data-in={g.key} className={landing}>
            <Cell line={lineId.group(g.key)} cell={0} active={own(lineId.group(g.key))} span={shared.cells} finger={finger}>
              <span className="flex min-w-0 items-center gap-200">
                <Button emphasis="low" size={size} icon={<Arrow open={g.open} />} label={g.toggleLabel} aria-expanded={g.open} onClick={() => onToggleGroup?.(g.key)} />
                {g.heading}
                <Count group={g} />
                {add && (
                  <Button emphasis="low" size={size} icon={<Plus />} aria-label={add} onClick={() => addToGroup!.add(g.key)}>
                    {addToGroup!.text}
                  </Button>
                )}
                {groupMenu && <Button emphasis="low" size={size} icon={<Dots />} label={groupMenu.label(g)} aria-haspopup="menu" onClick={(e) => groupMenu.open(g.key, e.currentTarget)} />}
              </span>
            </Cell>
          </tr>
          {head}
        </tbody>
      )}
      {part.blocks.map(({ id, rows, cut }, i) => {
        const holds = rows.some((r) => lineId.row(part.key, rowKey(r)) === at);
        const names = !!naming && rows.some((r) => rowKey(r) === naming.row);
        return (
          <GridBlock
            key={id}
            rows={rows}
            group={part.key}
            shared={shared}
            index={start + 1 + part.blocks.slice(0, i).reduce((n, b) => n + b.rows.length, 0)}
            windowed={windowed}
            first={(first && i === 0) || !!cut}
            at={holds ? at : null}
            cell={holds ? cell : 0}
            kept={names || (!!keep && rows.some((r) => keep.includes(rowKey(r))))}
            naming={names ? naming : undefined}
            openRow={rows.map(rowKey).filter((r) => open.includes(r)).join('\n') || undefined}
          />
        );
      })}
      {g?.open && g.foot && (
        <tbody>
          <FootRow id={lineId.groupFoot(g.key)} group={g.key} index={start + part.rows.length + 1} foot={g.foot} shared={shared} active={own(lineId.groupFoot(g.key))} />
        </tbody>
      )}
    </>
  );
}

type BlockProps<R> = {
  rows: readonly R[];
  group: string;
  shared: Shared<R>;
  index: number;
  windowed: boolean;
  first: boolean;
  /** The line in the tab order, when it is one of this block's. */
  at: string | null;
  cell: number;
  kept: boolean;
  naming?: RowNaming;
  /** The open row's keys that are this block's, a line each: a string, so a
   *  block compares it as it is. */
  openRow?: string;
};

function GridBlockOf<R>({ rows, group, shared, index, windowed, first, at, cell, kept, naming, openRow }: BlockProps<R>) {
  const { columns, rowKey, name, lead, onOpen, menu, cell: value, quiet, finger = false } = shared;
  const { ref, drawn, height } = useNear(windowed, kept || at !== null, rows.length, ROW_GUESS[finger ? 'finger' : 'wide'], first);
  if (!drawn) {
    return (
      <tbody ref={ref}>
        <tr aria-hidden="true">
          <td colSpan={shared.cells} height={height} />
        </tr>
      </tbody>
    );
  }
  const before = lead ? 1 : 0;
  const opened = openRow?.split('\n');
  return (
    <tbody ref={ref}>
      {rows.map((r, i) => {
        const id = lineId.row(group, rowKey(r));
        const active = at === id ? cell : null;
        const n = name(r);
        return (
          <tr
            key={rowKey(r)}
            aria-rowindex={index + i}
            aria-level={shared.tree ? (n.depth ?? 0) + 1 : undefined}
            aria-expanded={n.fold?.open}
            data-row={rowKey(r)}
            data-in={group}
            data-open={opened?.includes(rowKey(r)) || undefined}
            aria-current={opened?.includes(rowKey(r)) || undefined}
            className={`hover:bg-hover data-open:bg-primary-subtle data-lifted:bg-primary-subtle ${landing}`}
          >
            {lead && (
              <Cell line={id} cell={0} active={active} finger={finger}>
                <Checkbox size={finger ? 'finger' : 'md'} checked={lead.checked(r)} onCheckedChange={(on) => lead.onChange?.(r, on)} label={lead.label(r)} disabled={!lead.onChange} />
              </Cell>
            )}
            <Cell line={id} cell={before} active={active} finger={finger}>
              {Array.from({ length: n.depth ?? 0 }, (_, d) => (
                <span key={d} className="w-400 shrink-0" />
              ))}
              {shared.tree && (
                <span className="flex w-button-height-xs shrink-0">
                  {n.fold && <Button aria-hidden="true" tabIndex={-1} emphasis="low" size="xs" icon={<Arrow open={n.fold.open} />} label={n.fold.label} onClick={n.fold.toggle} />}
                </span>
              )}
              <NameOrField name={n} finger={finger} naming={naming?.row === rowKey(r) ? naming : undefined} onOpen={onOpen && ((e) => onOpen(r, e))} />
              {menu && naming?.row !== rowKey(r) && (finger ? (
                <span className="ml-auto flex shrink-0">
                  <Button emphasis="low" size="finger" icon={<Dots />} label={menu.label(r)} onClick={(e) => menu.open(r, e.currentTarget)} />
                </span>
              ) : (
                <RowTools label={menu.label(r)} onOpen={(at) => menu.open(r, at)} />
              ))}
            </Cell>
            {columns.map((c, k) => (
              <Cell key={c.key} line={id} cell={before + 1 + k} active={active} align={c.align} finger={finger} quiet={quiet ? c.label : undefined}>
                {value(r, c.key)}
              </Cell>
            ))}
            {shared.addColumn && <td aria-hidden="true" className={line} />}
          </tr>
        );
      })}
    </tbody>
  );
}
// A block is drawn again only when something of its own changed: moving the
// focus one row down must not draw five thousand.
const GridBlock = memo(GridBlockOf, (a, b) => {
  const { shared: x, ...restA } = a;
  const { shared: y, ...restB } = b;
  const same = (p: object, q: object) => Object.entries(p).every(([k, v]) => Object.is(v, (q as Record<string, unknown>)[k]));
  // `parts`, `foot` and the group callbacks are not a block's.
  return same(restA, restB) && x.columns === y.columns && x.cell === y.cell && x.name === y.name && x.lead === y.lead && x.onOpen === y.onOpen && x.menu === y.menu && x.rowKey === y.rowKey && x.tree === y.tree && x.quiet === y.quiet && x.finger === y.finger && !x.addColumn === !y.addColumn;
}) as typeof GridBlockOf;

/** ⋯ in a wide table's name cell, while the pointer is on the row (always
 *  where nothing hovers). The mouse's alone: the keyboard and a screen reader
 *  have Shift+F10 on any cell, and a second button in the cell would take the
 *  name's Enter. It listens to its row, so pointing at one draws nothing but
 *  this. */
function RowTools({ label, onOpen }: { label: string; onOpen: (at: HTMLElement) => void }) {
  const box = useRef<HTMLSpanElement>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const row = box.current?.closest('tr');
    if (!row) return;
    const enter = () => setOn(true);
    const leave = () => setOn(false);
    row.addEventListener('pointerenter', enter);
    row.addEventListener('pointerleave', leave);
    return () => {
      row.removeEventListener('pointerenter', enter);
      row.removeEventListener('pointerleave', leave);
    };
  }, []);
  return (
    <span ref={box} data-on={on || undefined} className="invisible ml-auto flex shrink-0 data-on:visible pointer-coarse:visible">
      <Button aria-hidden="true" tabIndex={-1} emphasis="low" size="xs" icon={<Dots />} label={label} onClick={(e) => onOpen(e.currentTarget.closest<HTMLElement>('[data-line]')!)} />
    </span>
  );
}

function NameOrField({ name, naming, onOpen, stacked, finger = stacked }: { name: RowName; naming?: RowNaming; onOpen?: (e: MouseEvent<HTMLAnchorElement>) => void; stacked?: boolean; finger?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  if (!naming) {
    // The box stays when the field goes, so focus can go back to the name.
    return (
      <div ref={box} className="flex min-w-0">
        <NameLink name={name} onOpen={onOpen} form={stacked ? 'stacked' : finger ? 'finger' : 'wide'} />
      </div>
    );
  }
  return (
    <div ref={box} className="flex w-full min-w-0">
      <LineEditor
        kind="name"
        label={naming.label}
        value={naming.value}
        finger={finger}
        onSave={naming.onSave}
        onClose={(key) => {
          naming.onClose();
          if (key) requestAnimationFrame(() => (box.current?.closest<HTMLElement>('[data-line]') ?? box.current?.querySelector('a'))?.focus());
        }}
      />
    </div>
  );
}

function NameLink({ name, onOpen, form }: { name: RowName; onOpen?: (e: MouseEvent<HTMLAnchorElement>) => void; form: 'wide' | 'finger' | 'stacked' }) {
  const wraps = form === 'stacked';
  return (
    <a href={name.href} title={wraps ? undefined : name.title} onClick={onOpen} className={nameLook({ form })}>
      {name.icon && (
        <span aria-hidden="true" className="flex shrink-0">
          {name.icon}
        </span>
      )}
      <span className={wraps ? 'min-w-0 break-words' : 'truncate'}>{name.title}</span>
    </a>
  );
}
const nameLook = cva(`flex items-center gap-150 rounded-sm font-button text-text-default hover:underline ${ring}`, {
  variants: { form: { stacked: 'min-h-button-height-finger w-full min-w-0 text-lg', finger: 'min-h-button-height-finger min-w-button-height-finger text-lg', wide: 'min-w-0 text-md' } },
});

function FootRow<R>({ id, group, index, foot, shared, active, top }: { id: string; group?: string; index: number; foot: TableFoot; shared: Shared<R>; active: number | null; top?: boolean }) {
  const before = shared.lead ? 1 : 0;
  const { calculate } = shared;
  const figure = (column: string, align: 'start' | 'center' | 'end' = 'start') => {
    const shown = foot[column];
    if (!calculate) return shown;
    const filled = shown !== undefined && shown !== null && shown !== '';
    return (
      <FigureButton filled={filled} label={calculate.label(column)} align={align} onOpen={(at) => calculate.open(column, at)}>
        {/* The narrow column of the checkbox has no room for a word. */}
        {filled ? <span className={column === LEAD ? undefined : 'truncate'}>{shown}</span> : column === LEAD ? null : calculate.text}
      </FigureButton>
    );
  };
  const box = (cell: number, content: ReactNode, align: 'start' | 'center' | 'end' = 'start') => (
    <td key={cell} data-line={id} data-cell={cell} tabIndex={active === cell ? 0 : -1} className={`px-200 py-100 text-xs text-text-muted ${top ? 'border-t-(length:--border-width-hairline) border-border-default' : ''} ${ring}`}>
      <div className={cellBox({ align })}>{content}</div>
    </td>
  );
  return (
    <tr aria-rowindex={index} data-in={group} data-foot={group === undefined ? undefined : ''} className={landing}>
      {shared.lead && box(0, figure(LEAD, 'center'), 'center')}
      {box(before, foot[NAME])}
      {shared.columns.map((c, i) => box(before + 1 + i, figure(c.key, c.align), c.align))}
      {shared.addColumn && <td aria-hidden="true" className={top ? 'border-t-(length:--border-width-hairline) border-border-default' : undefined} />}
    </tr>
  );
}

const figureLook = cva(`flex min-h-button-height-xs w-full min-w-0 cursor-pointer items-center rounded-sm hover:bg-hover ${ring}`, { variants: { align: { start: 'justify-start', center: 'justify-center', end: 'justify-end' } } });

/** A figure that is pressed to choose another. Without one it says what it is
 *  for only while the pointer is on it: a foot is for reading. */
function FigureButton({ label, filled, align, onOpen, children }: { label: string; filled: boolean; align: 'start' | 'center' | 'end'; onOpen: (at: HTMLElement) => void; children: ReactNode }) {
  const [on, setOn] = useState(false);
  return (
    <button
      type="button"
      aria-haspopup="menu"
      aria-label={filled ? undefined : label}
      aria-description={filled ? label : undefined}
      title={label}
      className={figureLook({ align })}
      onPointerEnter={() => setOn(true)}
      onPointerLeave={() => setOn(false)}
      onClick={(e) => onOpen(e.currentTarget.closest<HTMLElement>('[data-line]')!)}
    >
      {(filled || on) && children}
    </button>
  );
}

// ---- A phone's rows ----

function Stacked<R>(props: FormProps<R>) {
  const { label, parts, windowed, columns, nameLabel, foot, keep, lead, onToggleGroup, addToGroup, rowKey, naming, groupMenu, newGroup, calculate, flush = false } = props;
  const named = namingPart(props);
  const figures = (f: TableFoot) => {
    const shown = figuresOf(f);
    if (!calculate) return <div className={totalsLook({ pressed: false, flush })}>{shown}</div>;
    return (
      <button type="button" aria-haspopup="menu" aria-description={calculate.hint} className={totalsLook({ pressed: true, flush })} onClick={(e) => calculate.open(null, e.currentTarget)}>
        {shown}
      </button>
    );
  };
  const figuresOf = (f: TableFoot) => (
    <>
      {f[NAME] != null && <span>{f[NAME]}</span>}
      {lead && f[LEAD] != null && f[LEAD] !== '' && (
        <span>
          {lead.heading}: {f[LEAD]}
        </span>
      )}
      {columns.map((c) => f[c.key] != null && f[c.key] !== '' && (
        <span key={c.key}>
          {c.label}: {f[c.key]}
        </span>
      ))}
    </>
  );
  return (
    <div role="group" aria-label={label}>
      {parts.map((p, i) => {
        const g = p.group;
        const add = g && addToGroup?.label(g);
        return (
          <Arriving
            key={p.key}
            windowed={windowed && !!g}
            held={named === p.key || p.rows.some((r) => !!keep?.includes(rowKey(r)))}
            first={i < 10}
            height={guessOf(p, ROW_GUESS.stacked)}
          >
            {() => (
                <section aria-label={g?.label ?? nameLabel}>
                  {g && (
                    <div className={groupLook({ flush })}>
                      {g.heading}
                      <Count group={g} />
                      <span className="ml-auto flex shrink-0">
                        {add && <Button emphasis="low" size="finger" icon={<Plus />} label={add} onClick={() => addToGroup!.add(g.key)} />}
                        {groupMenu && <Button emphasis="low" size="finger" icon={<Dots />} label={groupMenu.label(g)} aria-haspopup="menu" onClick={(e) => groupMenu.open(g.key, e.currentTarget)} />}
                        <Button emphasis="low" size="finger" icon={<Arrow open={g.open} />} label={g.toggleLabel} aria-expanded={g.open} onClick={() => onToggleGroup?.(g.key)} />
                      </span>
                    </div>
                  )}
                  {p.blocks.map(({ id, rows, cut }, k) => (
                    <StackedBlock
                      key={id}
                      rows={rows}
                      shared={props}
                      group={p.key}
                      windowed={windowed}
                      first={(i === 0 && k === 0) || !!cut}
                      kept={rows.some((r) => keep?.includes(rowKey(r)) || naming?.row === rowKey(r))}
                      naming={named === p.key ? naming : undefined}
                    />
                  ))}
                  {g?.open && g.foot && figures(g.foot)}
                </section>
            )}
          </Arriving>
        );
      })}
      {newGroup && (
        <div className={underLook({ flush, line: true })}>
          <Button emphasis="low" size="finger" icon={<Plus />} aria-haspopup="dialog" onClick={(e) => newGroup.open(e.currentTarget)}>
            {newGroup.text}
          </Button>
        </div>
      )}
      {foot && figures(foot)}
      {/* Without a line of figures there is no heading to choose one from. */}
      {!foot && calculate && parts.some((p) => p.group ? p.group.rows.length > 0 : p.rows.length > 0) && (
        <div className={underLook({ flush })}>
          <Button emphasis="low" size="finger" aria-haspopup="menu" onClick={(e) => calculate.open(null, e.currentTarget)}>
            {calculate.text}
          </Button>
        </div>
      )}
    </div>
  );
}
// Its side margins are the screen's, unless the page around it has them.
const groupLook = cva(`flex items-center gap-200 ${line}`, { variants: { flush: { true: '', false: 'bg-surface-sidebar pl-400' } }, defaultVariants: { flush: false } });
const underLook = cva('flex', { variants: { flush: { true: '', false: 'px-200' }, line: { true: line, false: '' } }, defaultVariants: { flush: false } });
const valuesLook = cva('flex flex-col gap-150', {
  variants: { lead: { true: 'pl-button-height-finger', false: '' }, flush: { true: '', false: 'pr-400' } },
  compoundVariants: [{ lead: false, flush: false, class: 'pl-400' }],
});
const totalsLook = cva('flex w-full flex-wrap items-center gap-x-400 gap-y-100 text-left text-sm text-text-muted', {
  variants: { flush: { true: '', false: 'px-400' }, pressed: { true: `min-h-button-height-finger cursor-pointer py-300 ${ring}`, false: 'py-300' } },
  defaultVariants: { flush: false },
});

function StackedBlock<R>({ rows, group, shared, windowed, first, kept, naming }: { rows: readonly R[]; group: string; shared: TableProps<R>; windowed: boolean; first: boolean; kept: boolean; naming?: RowNaming }) {
  // Nothing says which row is in use here as the grid's Tab stop does: the
  // block that focus is in stays drawn.
  const [focused, setFocused] = useState(false);
  const { ref, drawn, height } = useNear(windowed, kept || focused, rows.length, ROW_GUESS.stacked, first);
  const blur = useCallback((e: { currentTarget: Element; relatedTarget: EventTarget | null }) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false);
  }, []);
  if (!drawn) {
    return (
      <div ref={ref} aria-hidden="true">
        <svg width="1" height={height} className="block" />
      </div>
    );
  }
  const { columns, rowKey, name, lead, onOpen, menu, cell, long, flush = false } = shared;
  return (
    <div ref={ref} role="list" onFocus={() => setFocused(true)} onBlur={blur}>
      {rows.map((r) => {
        const n = name(r);
        const values = columns.map((c) => ({ c, value: cell(r, c.key) })).filter((x) => x.value !== null && x.value !== undefined && x.value !== '');
        return (
          <div key={rowKey(r)} role="listitem" data-row={rowKey(r)} data-in={group} className={`flex flex-col gap-100 py-150 ${line}`}>
            <div className="flex items-center">
              {lead ? <Checkbox size="finger" checked={lead.checked(r)} onCheckedChange={(on) => lead.onChange?.(r, on)} label={lead.label(r)} disabled={!lead.onChange} /> : !flush && <span className="w-400 shrink-0" />}
              <div className="w-full min-w-0">
                {n.partOf && <p className="truncate text-xs text-text-muted">{n.partOf}</p>}
                <NameOrField name={n} stacked naming={naming?.row === rowKey(r) ? naming : undefined} onOpen={onOpen && ((e) => onOpen(r, e))} />
              </div>
              {menu ? (
                <span className="flex shrink-0">
                  <Button emphasis="low" size="finger" icon={<Dots />} label={menu.label(r)} onClick={(e) => menu.open(r, e.currentTarget)} />
                </span>
              ) : (
                !flush && <span className="w-400 shrink-0" />
              )}
            </div>
            {values.length > 0 && (
              <div className={valuesLook({ lead: !!lead, flush })}>
                {pairs(values, ({ c }) => !!long?.(r, c.key)).map((pair) => (
                  <dl key={pair[0].c.key} className="flex gap-300">
                    {pair.map(({ c, value }) => (
                      <div key={c.key} className="flex w-full min-w-0 flex-col gap-50">
                        <dt className="truncate text-xs text-text-muted">{c.label}</dt>
                        <dd className="flex min-h-button-height-xs min-w-0 items-center">{value}</dd>
                      </div>
                    ))}
                  </dl>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
