import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Tooltip as BaseTooltip } from '@base-ui/react/tooltip';
import { cva } from 'class-variance-authority';
import {
  ArcElement,
  BarController,
  BarElement,
  CategoryScale,
  Chart as ChartJs,
  DoughnutController,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
  type ActiveElement,
  type ChartConfiguration,
  type Scale,
  type TooltipModel,
} from 'chart.js';
import { onThemeChange, readInk, valueLabels, type ChartInk } from '../../../web/src/chartTheme';
import { Button } from './Button';

// A chart (spec 036, T041): bars, bars on their side, a line or a donut, drawn
// by Chart.js on a canvas in the colours of web/'s chartTheme.ts, so it looks
// as the current frontend's. It comes with that library: only ever loaded with
// the view that draws one.
//
// A canvas gives a keyboard and a screen reader nothing to hold. So each part
// is a button too, its name and its value: the legend of a donut and a line,
// and one Tab stop, ← → ↑ ↓ Home and End going through them. The one that has
// the focus is lit in the picture. What is said over a part, and a donut's
// total, are text on the page, not in the picture.
//
// Around it ChartFrame (its caption, what can be done with it, what is said
// under it), and in its place ChartNumber (one number) or beside it ChartTable
// (every group in rows). They own their look: no className or style from where
// they are used, and every string is the caller's, already translated.

// Only what the four kinds use; the library leaves out the rest.
ChartJs.register(BarController, BarElement, LineController, LineElement, PointElement, DoughnutController, ArcElement, CategoryScale, LinearScale, Tooltip);

export type ChartShape = 'bar' | 'hbar' | 'line' | 'donut';
export type ChartHeight = 'small' | 'medium' | 'large' | 'xlarge';
export type ChartPart = {
  key: string;
  label: string;
  value: number | null;
  /** The value as it reads. */
  text: string;
  /** The design token it is painted with: "--color-data-3". */
  token: string;
  /** Said over it: "Click to view data". Without one it does nothing. */
  hint?: string;
};

/** The picture at twice its pixels, and how large it stands on the page. */
export type ChartPlot = { canvas: HTMLCanvasElement; width: number; height: number };
export type ChartHandle = { plot: () => ChartPlot | null };

export type ChartProps = {
  shape: ChartShape;
  parts: readonly ChartPart[];
  height: ChartHeight;
  /** What the parts are together, for a screen reader. */
  partsLabel: string;
  /** Each part's value drawn beside it, worded by this. */
  values?: (value: number) => string;
  /** Where the parts' buttons stand. Hidden, they come back for the keyboard. */
  legend: 'bottom' | 'right' | 'none';
  /** In a donut's hole. */
  centre?: { value: string; label: string };
  /** The part whose rows are listed; undefined where pressing one does
   *  something else. */
  chosen?: string | null;
  onChoose: (key: string) => void;
  finger?: boolean;
};

const heights = {
  small: 'h-chart-height-small',
  medium: 'h-chart-height-medium',
  large: 'h-chart-height-large',
  xlarge: 'h-chart-height-xlarge',
};
const plotLook = cva('flex min-w-0', { variants: { beside: { true: 'items-center gap-400', false: 'flex-col gap-200' } } });
// Beside its legend it keeps as much width as the lowest is high, for a round
// donut: a long name gives way, not the picture.
const canvasLook = cva('relative', { variants: { height: heights, beside: { true: 'w-0 min-w-chart-height-small flex-auto', false: 'w-full min-w-0' } } });
const legendLook = cva('min-w-0', {
  variants: {
    place: {
      bottom: 'flex flex-wrap justify-center gap-x-100 gap-y-50',
      right: 'flex max-w-popover-width flex-col items-start gap-50',
      // From sight only: a keyboard and a screen reader still find it.
      none: 'flex h-0 flex-wrap overflow-hidden',
    },
  },
});

/** A name along an axis: Chart.js lets a long one run off the picture, its
 *  beginning first. The whole name is in the legend and over its part. */
const MOST_ALONG_AXIS = 24;
function short(name: string) {
  const letters = [...name];
  return letters.length > MOST_ALONG_AXIS ? `${letters.slice(0, MOST_ALONG_AXIS - 1).join('').trimEnd()}…` : name;
}

/** What Chart.js is given: the same again draws nothing. */
type Drawn = { labels: string[]; values: (number | null)[]; fill: string | string[]; line: string | string[]; points: string[] };
function drawnIn(ink: ChartInk, shape: ChartShape, parts: readonly ChartPart[]): Drawn {
  const line = shape === 'line';
  return {
    labels: parts.map((p) => p.label),
    values: parts.map((p) => p.value),
    fill: line ? ink.colours[0] : ink.colours,
    line: shape === 'donut' ? ink.surface : line ? ink.colours[0] : ink.colours,
    points: ink.colours,
  };
}

export const Chart = forwardRef<ChartHandle, ChartProps>(function Chart({ shape, parts, height, partsLabel, values, legend, centre, chosen, onChoose, finger = false }, ref) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const group = useRef<HTMLDivElement>(null);
  const chart = useRef<ChartJs | null>(null);
  /** What it shows now, to leave it alone when the same comes again. */
  const shown = useRef('');
  const now = useRef({ parts, values, onChoose });
  now.current = { parts, values, onChoose };
  const [theme, setTheme] = useState(0);
  useEffect(() => onThemeChange(() => setTheme((n) => n + 1)), []);
  const [over, setOver] = useState<{ x: number; y: number; index: number } | null>(null);
  // Tab comes back to the part it left, by its place when that part is gone.
  const [stop, setStop] = useState(0);
  const [within, setWithin] = useState(false);

  // Built anew for what Chart.js cannot change on a chart that is there: its
  // kind, its colours' theme, whether values are drawn.
  const labelled = !!values;
  useLayoutEffect(() => {
    const el = canvas.current!;
    const ink = readInk(el, now.current.parts.map((p) => p.token));
    const d = drawnIn(ink, shape, now.current.parts);
    shown.current = JSON.stringify(d);
    ChartJs.defaults.font.family = ink.font;
    ChartJs.defaults.font.size = ink.fontSize;
    ChartJs.defaults.color = ink.muted;
    const axis = { beginAtZero: true, grid: { color: ink.grid }, border: { color: ink.grid }, ticks: { color: ink.muted } };
    const named = {
      ...axis,
      ticks: {
        ...axis.ticks,
        callback(this: Scale, value: string | number) {
          return short(this.getLabelForValue(value as number));
        },
      },
    };
    const donut = shape === 'donut';
    const line = shape === 'line';
    const made = new ChartJs(el, {
      type: donut ? 'doughnut' : line ? 'line' : 'bar',
      data: {
        labels: d.labels,
        datasets: [{ data: d.values, backgroundColor: d.fill, borderColor: d.line, pointBackgroundColor: d.points, pointRadius: 4, borderWidth: donut || line ? 2 : 0, borderRadius: donut ? 0 : 3, maxBarThickness: 48 }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        indexAxis: shape === 'hbar' ? 'y' : 'x',
        animation: ink.reducedMotion ? false : { duration: 200 },
        cutout: donut ? '64%' : undefined,
        plugins: {
          legend: { display: false },
          tooltip: {
            enabled: false,
            external: ({ tooltip }: { tooltip: TooltipModel<'bar'> }) => {
              const index = tooltip.dataPoints?.[0]?.dataIndex;
              if (tooltip.opacity === 0 || index === undefined) return setOver(null);
              // Told at every move of the pointer: anew only when it moved.
              setOver((cur) => (cur && cur.index === index && cur.x === tooltip.caretX && cur.y === tooltip.caretY ? cur : { x: tooltip.caretX, y: tooltip.caretY, index }));
            },
          },
        },
        scales: donut ? {} : shape === 'hbar' ? { x: axis, y: named } : { x: named, y: axis },
        // Room for the values: beside bars on their side, else above.
        layout: labelled ? { padding: shape === 'hbar' ? { right: ink.fontSize * 4 } : { top: ink.fontSize * 2 } } : undefined,
        onClick: (_e: unknown, hit: ActiveElement[]) => {
          const part = hit[0] && now.current.parts[hit[0].index];
          if (part?.hint) now.current.onChoose(part.key);
        },
      },
      plugins: labelled ? [valueLabels(ink, shape, (v) => now.current.values?.(v) ?? '')] : [],
      // Which options there are depends on the kind, which is not known here.
    } as unknown as ChartConfiguration);
    chart.current = made;
    return () => {
      made.destroy();
      chart.current = null;
      setOver(null);
    };
  }, [shape, theme, labelled]);

  /** Lit, as under the pointer. */
  const light = useCallback((index: number | null) => {
    const c = chart.current;
    if (!c) return;
    const active = index === null ? [] : [{ datasetIndex: 0, index }];
    c.setActiveElements(active);
    c.tooltip?.setActiveElements(active, { x: 0, y: 0 });
    c.update();
  }, []);

  // Other numbers, another order or other colours: the chart that is there
  // goes over to them, and does not grow from nothing again.
  useLayoutEffect(() => {
    const c = chart.current;
    if (!c || !canvas.current) return;
    const ink = readInk(canvas.current, parts.map((p) => p.token));
    const d = drawnIn(ink, shape, parts);
    const json = JSON.stringify(d);
    if (json === shown.current) return;
    shown.current = json;
    c.data.labels = d.labels;
    Object.assign(c.data.datasets[0], { data: d.values, backgroundColor: d.fill, borderColor: d.line, pointBackgroundColor: d.points });
    // What was lit may be another part by now.
    c.setActiveElements([]);
    c.tooltip?.setActiveElements([], { x: 0, y: 0 });
    setOver(null);
    c.update(ink.reducedMotion ? 'none' : undefined);
    const focused = buttonsOf(group.current).indexOf(document.activeElement as HTMLElement);
    if (focused >= 0) light(focused);
  }, [shape, parts, light]);

  useImperativeHandle(ref, () => ({
    plot: () => {
      const c = chart.current;
      if (!c) return null;
      const before = c.options.devicePixelRatio;
      const draw = (ratio: number | undefined) => {
        c.options.devicePixelRatio = ratio;
        c.resize();
        c.update('none');
      };
      // Nothing lit in it: the button pressed to save it had the pointer.
      c.setActiveElements([]);
      draw(2);
      const copy = document.createElement('canvas');
      copy.width = c.canvas.width;
      copy.height = c.canvas.height;
      copy.getContext('2d')?.drawImage(c.canvas, 0, 0);
      draw(before);
      return { canvas: copy, width: c.canvas.clientWidth, height: c.canvas.clientHeight };
    },
  }), []);

  const move = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const buttons = buttonsOf(group.current);
    const at = buttons.indexOf(e.target as HTMLElement);
    const to = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: buttons.length - 1 }[e.key];
    if (at < 0 || to === undefined) return;
    e.preventDefault();
    buttons[to]?.focus();
  };

  const said = over && parts[over.index];
  const x = over?.x ?? 0;
  const y = over?.y ?? 0;
  const anchor = useMemo(
    () => ({
      getBoundingClientRect: () => {
        const box = canvas.current?.getBoundingClientRect();
        return new DOMRect((box?.x ?? 0) + x, (box?.y ?? 0) + y, 0, 0);
      },
      // It goes along when the page scrolls.
      contextElement: canvas.current ?? undefined,
    }),
    [x, y],
  );
  // Beside it there is no room on a phone. A hidden one is there while the
  // focus is in it: nobody can use what they do not see.
  const place = (legend === 'right' && finger) || (legend === 'none' && within) ? 'bottom' : legend;
  const beside = place === 'right';
  const tab = Math.min(stop, parts.length - 1);
  return (
    <div className={plotLook({ beside })}>
      <div className={canvasLook({ height, beside })}>
        <canvas ref={canvas} aria-hidden="true" />
        {centre && (
          <p className="pointer-events-none absolute inset-0 m-0 flex flex-col items-center justify-center">
            <span className="text-xl font-button text-text-default">{centre.value}</span> <span className="text-sm text-text-muted">{centre.label}</span>
          </p>
        )}
      </div>
      <div ref={group} role="group" aria-label={partsLabel} className={legendLook({ place })} onKeyDown={move} onFocus={() => setWithin(true)} onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setWithin(false)}>
        {parts.map((p, i) => (
          <Button
            key={p.key}
            emphasis="low"
            size={finger ? 'finger' : 'sm'}
            cut
            icon={<Swatch token={p.token} />}
            tabIndex={i === tab ? 0 : -1}
            pressed={chosen === undefined || !p.hint ? undefined : chosen === p.key}
            aria-disabled={p.hint ? undefined : true}
            onFocus={() => {
              setStop(i);
              light(i);
            }}
            onBlur={() => light(null)}
            onClick={() => p.hint && onChoose(p.key)}
          >
            {/* A name without room is cut off, never its value. */}
            <span className="flex items-center gap-150">
              <span className="min-w-0 truncate py-50">{p.label}</span> <span className="text-text-muted">{p.text}</span>
            </span>
          </Button>
        ))}
      </div>
      <BaseTooltip.Root open={!!said} onOpenChange={(open) => !open && setOver(null)}>
        <BaseTooltip.Portal>
          <BaseTooltip.Positioner anchor={anchor} side="top" sideOffset={8} collisionPadding={8} className="pointer-events-none z-(--popover-layer)">
            <BaseTooltip.Popup className="flex max-w-popover-width flex-col gap-50 rounded-lg bg-surface-raised px-200 py-150 text-sm text-text-default shadow-overlay">
              {said && (
                <>
                  <span className="font-button break-words">{said.label}</span>
                  <span>{said.text}</span>
                  {said.hint && <span className="text-xs text-text-muted">{said.hint}</span>}
                </>
              )}
            </BaseTooltip.Popup>
          </BaseTooltip.Positioner>
        </BaseTooltip.Portal>
      </BaseTooltip.Root>
    </div>
  );
});

const buttonsOf = (group: HTMLElement | null) => [...(group?.querySelectorAll<HTMLElement>('button') ?? [])];

/** The part's own colour, which is data: which token, no class can say. */
const Swatch = ({ token }: { token: string }) => (
  <svg viewBox="0 0 12 12" aria-hidden="true" className="size-150 shrink-0 rounded-xs">
    <rect width="12" height="12" fill={`var(${token})`} />
  </svg>
);

// ---- Around it ----

export type ChartFrameProps = {
  caption: string;
  /** What can be done with it: a few buttons, across from the caption. */
  actions?: ReactNode;
  /** In a document, or anywhere that has its own edge. */
  flush?: boolean;
  /** Lines under it: what it adds up to, what is left out. */
  notes: readonly { key: string; text: string }[];
  /** Under those: its table, the rows behind a part. */
  below?: ReactNode;
  children: ReactNode;
};

const frame = cva('m-0 flex min-w-0 flex-col gap-200 py-200', { variants: { flush: { true: '', false: 'px-400' } } });

export const ChartFrame = forwardRef<HTMLElement, ChartFrameProps>(function ChartFrame({ caption, actions, flush = false, notes, below, children }, ref) {
  return (
    <figure ref={ref} aria-label={caption} className={frame({ flush })}>
      <div className="flex flex-wrap items-center justify-between gap-x-200 gap-y-100">
        <figcaption className="min-w-0 text-md font-button break-words text-text-default">{caption}</figcaption>
        {actions && <div className="ml-auto flex items-center gap-50">{actions}</div>}
      </div>
      {children}
      {notes.length > 0 && (
        <div className="flex flex-col gap-50 text-sm break-words text-text-muted">
          {notes.map((n) => (
            <p key={n.key} className="m-0">
              {n.text}
            </p>
          ))}
        </div>
      )}
      {below}
    </figure>
  );
});

const number = cva('flex flex-col items-center justify-center gap-100 text-center', { variants: { height: heights } });

/** One number, as large as a chart. */
export function ChartNumber({ title, value, height }: { title: string; value: string; height: ChartHeight }) {
  return (
    <div className={number({ height })}>
      <span className="max-w-full text-lg font-button break-words text-text-default">{title}</span>
      <span className="text-display font-button text-text-default">{value}</span>
    </div>
  );
}

export type ChartTableProps = {
  caption: string;
  head: readonly [string, string, string];
  rows: readonly { key: string; name: string; value: string; rows: string; /** Not in the chart. */ hidden?: boolean }[];
};

const tableRow = cva('border-t-(length:--border-width-hairline) border-border-default', { variants: { hidden: { true: 'text-text-muted', false: 'text-text-default' } } });

/** Every group in rows, those the chart hides or folds among them. */
export function ChartTable({ caption, head, rows }: ChartTableProps) {
  return (
    <table aria-label={caption} className="w-full border-collapse text-sm">
      <thead>
        <tr className="text-text-muted">
          <th scope="col" className="py-100 text-left font-button">
            {head[0]}
          </th>
          {head.slice(1).map((h) => (
            <th key={h} scope="col" className="py-100 pl-200 text-right font-button">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key} className={tableRow({ hidden: !!r.hidden })}>
            <th scope="row" className="py-100 text-left font-sans break-words">
              {r.name}
            </th>
            <td className="py-100 pl-200 text-right">{r.value}</td>
            <td className="py-100 pl-200 text-right">{r.rows}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
