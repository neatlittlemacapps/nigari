import { createContext, forwardRef, useContext, useEffect, useRef, useState, type HTMLAttributes, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { gridTemplate, moveDivider } from '../../../web/src/columnWidths';
import { DropLine, type DropEdge } from './DropLine';

// Blocks side by side (spec 033, T051): a row of 2 to 4 columns whose widths
// are percents of the row (70/30), the stored layout web/ reads too
// (web/src/columnWidths.ts). Between two columns, a divider a person drags,
// or moves with the arrow keys, to change the split; while it moves, the two
// columns' share shows on it ("60 / 40", D4). Let go, `onResize` gets the new
// widths: one change, not one per pixel, because every change goes into the
// undo history and over the wire to the others editing.
//
// A row under NARROW px (every phone) puts the columns one under the other,
// at full width, with no dividers: a 30 % column on a 390 px screen is a
// sliver (D4). Measured on the row itself, not the
// screen, so a row in a narrow place stacks too. `stacked` forces it.
//
// The widths are the ONE style in src/ui/: a grid track per column, from the
// stored numbers. A split a person drags to is data, which no token or class
// can hold (owner, 2026-12-09; check-ui allows `gridTemplateColumns` here and
// nowhere else). Everything else is token classes.
//
// Column is the part a column draws: it takes the editor's attributes, so it
// can be the editor element itself. Owns its look: no className or style
// from where it is used.

type Row = {
  widths: readonly number[];
  stacked: boolean;
  /** Undefined: the dividers are not shown (a reader). */
  start?: (i: number, e: PointerEvent<HTMLDivElement>) => void;
  nudge?: (i: number, by: number) => void;
  dragging: number | null;
  label: (left: number, right: number) => string;
  dividerLabel: string;
};
const RowCtx = createContext<Row | null>(null);

/** How far an arrow key moves a divider, in percent of the row. */
const STEP = 5;
/** Below this many pixels wide, the row stacks: wider than the widest
 *  phone held upright, narrower than a tablet's page. */
const NARROW = 480;

export type ColumnRowProps = {
  widths: readonly number[];
  /** One under the other whatever the width (otherwise measured). */
  stacked?: boolean;
  /** Called once a drag or a key ends with the new widths; without it the
   *  dividers are not shown. */
  onResize?: (widths: number[]) => void;
  /** The split as the divider shows it, already translated ("60 / 40"). */
  splitLabel: (left: number, right: number) => string;
  /** The divider's name for assistive technology, already translated. */
  dividerLabel: string;
  children: ReactNode;
} & Omit<HTMLAttributes<HTMLDivElement>, 'className' | 'style' | 'children'>;

export const ColumnRow = forwardRef<HTMLDivElement, ColumnRowProps>(function ColumnRow(
  { widths, stacked: forced = false, onResize, splitLabel, dividerLabel, children, ...rest },
  outer,
) {
  const row = useRef<HTMLDivElement | null>(null);
  // The row is measured here and is the editor's element too.
  const setRow = (el: HTMLDivElement | null) => {
    row.current = el;
    if (typeof outer === 'function') outer(el);
    else if (outer) outer.current = el;
  };
  // The widths being dragged, kept here so the drag is local and instant.
  const [drag, setDrag] = useState<{ at: number; widths: number[] } | null>(null);
  const shown = drag?.widths ?? widths;
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    // Stacking does not change the row's width, so this cannot flip back
    // and forth.
    const ro = new ResizeObserver(([entry]) => setNarrow(entry.contentRect.width < NARROW));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const stacked = forced || narrow;

  const start = (i: number, e: PointerEvent<HTMLDivElement>) => {
    const el = row.current;
    if (!el || !onResize) return;
    e.preventDefault();
    e.stopPropagation();
    const x0 = e.clientX;
    const from = [...widths];
    const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
    const track = el.getBoundingClientRect().width - gap * (from.length - 1);
    const at = (x: number) => moveDivider(from, i, ((x - x0) / track) * 100);
    let last = from;
    setDrag({ at: i, widths: from });
    const move = (ev: globalThis.PointerEvent) => {
      last = at(ev.clientX);
      setDrag({ at: i, widths: last });
    };
    const stop = () => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', stop);
      document.removeEventListener('pointercancel', stop);
      setDrag(null);
      if (last.some((w, j) => w !== from[j])) onResize(last);
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', stop);
    document.addEventListener('pointercancel', stop);
  };

  const nudge = (i: number, by: number) => {
    if (!onResize) return;
    const next = moveDivider(widths, i, by);
    if (next.some((w, j) => w !== widths[j])) onResize(next);
  };

  const ctx: Row = {
    widths: shown,
    stacked,
    start: onResize && !stacked ? start : undefined,
    nudge: onResize && !stacked ? nudge : undefined,
    dragging: drag?.at ?? null,
    label: splitLabel,
    dividerLabel,
  };

  return (
    <RowCtx.Provider value={ctx}>
      {stacked ? (
        <div {...rest} ref={setRow} className="my-150 flex flex-col gap-300">
          {children}
        </div>
      ) : (
        <div {...rest} ref={setRow} className="my-150 grid gap-400" style={{ gridTemplateColumns: gridTemplate(shown) }}>
          {children}
        </div>
      )}
    </RowCtx.Provider>
  );
});

export type ColumnProps = {
  /** Which column of the row this is, from 0. */
  index: number;
  /** A dragged block would open a new column at this edge: the line there. */
  drop?: DropEdge | null;
  children: ReactNode;
} & Omit<HTMLAttributes<HTMLDivElement>, 'className' | 'style' | 'children'>;

export const Column = forwardRef<HTMLDivElement, ColumnProps>(function Column({ index, drop, children, ...rest }, ref) {
  const row = useContext(RowCtx);
  const last = !row || index >= row.widths.length - 1;
  const left = row?.widths[index] ?? 0;
  const right = row?.widths[index + 1] ?? 0;
  const dragging = row?.dragging === index;

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!row?.nudge) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      e.stopPropagation();
      row.nudge(index, e.key === 'ArrowLeft' ? -STEP : STEP);
    }
  };

  return (
    <div {...rest} ref={ref} className="relative min-w-0">
      {children}
      {drop && <DropLine edge={drop} />}
      {!last && row?.start && (
        // Sits in the gap after this column (the outer box, as wide as the
        // gap) and is 24px wide itself: the gap alone (16px) was under WCAG
        // 2.5.8's 24px target (ux-ui-audit of slice 3). The extra 8px reach
        // back over this column, which it is drawn above (justify-end: a flex
        // item wider than its box overflows at the start). Centred on the gap
        // instead, its right 4px lay under the next column and did not grab.
        // Not editable text, so the editor leaves it be.
        <div contentEditable={false} className="absolute top-0 bottom-0 left-full flex w-400 justify-end">
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label={row.dividerLabel}
            aria-valuenow={left}
            aria-valuemin={0}
            aria-valuemax={left + right}
            aria-valuetext={row.label(left, right)}
            tabIndex={0}
            onPointerDown={(e) => row.start?.(index, e)}
            onKeyDown={onKeyDown}
            className="flex w-600 shrink-0 cursor-col-resize touch-none justify-end rounded-sm select-none hover:bg-hover focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus"
          >
            {/* The gap's own width at the right end, so the line and the split
                stay centred on the gap. */}
            <span className="relative flex w-400 justify-center">
              {/* The line in the gap, while it moves: where the edge will be. */}
              {dragging && <span aria-hidden="true" className="w-(--border-width-hairline) bg-accent-default" />}
              {dragging && (
                <span className="absolute bottom-full mb-50 rounded-sm bg-surface-raised px-100 py-50 text-xs whitespace-nowrap text-text-default shadow-overlay">
                  {row.label(left, right)}
                </span>
              )}
            </span>
          </div>
        </div>
      )}
    </div>
  );
});
