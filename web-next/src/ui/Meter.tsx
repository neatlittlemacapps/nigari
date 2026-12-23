// A number against its whole (spec 035, T009): a bar or a ring, with the
// figure beside it. For a number, formula or rollup set to be drawn so, and
// for a checklist's progress. The figure carries the meaning, so the drawing
// is hidden from a screen reader.
//
// The fill is SVG geometry (a rect's width, a circle's dash), because a share
// is data and no token can hold every one. Owns its look: no className or
// style from where it is used.

export type MeterProps = {
  shape: 'bar' | 'ring';
  /** 0 to 1; outside it, the drawing stays empty or full. */
  share: number;
  /** The figure, already worded ("40", "67%"). */
  text: string;
  /** The figure and its whole, the tooltip ("40 / 60"). */
  title: string;
};

const RADIUS = 7;
const AROUND = 2 * Math.PI * RADIUS;

export function Meter({ shape, share, text, title }: MeterProps) {
  const part = Math.min(1, Math.max(0, share));
  return (
    <span title={title} className="inline-flex max-w-full min-w-0 items-center gap-200 text-sm text-text-default">
      {shape === 'ring' ? (
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" strokeWidth="3" aria-hidden="true" className="shrink-0">
          <circle cx="9" cy="9" r={RADIUS} className="stroke-active" />
          {part > 0 && <circle cx="9" cy="9" r={RADIUS} strokeDasharray={`${AROUND * part} ${AROUND}`} transform="rotate(-90 9 9)" className="stroke-primary" />}
        </svg>
      ) : (
        <svg height="6" aria-hidden="true" className="w-button-height-finger shrink-0 overflow-hidden rounded-full">
          <rect width="100%" height="6" className="fill-active" />
          <rect width={`${part * 100}%`} height="6" className="fill-primary" />
        </svg>
      )}
      <span className="truncate">{text}</span>
    </span>
  );
}
