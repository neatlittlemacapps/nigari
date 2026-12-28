// A page's cover can be a gradient, stored as CSS (web/'s Editor.tsx,
// server/covers.go). No element here takes a style, so it is read into what an
// SVG draws (spec 036, T025). Pure, for scripts/check-table.mjs.

export type Gradient = { x1: number; y1: number; x2: number; y2: number; stops: { offset: number; color: string }[] };

const SIDES: Record<string, number> = { top: 0, right: 90, bottom: 180, left: 270, 'top right': 45, 'right top': 45, 'bottom right': 135, 'right bottom': 135, 'bottom left': 225, 'left bottom': 225, 'top left': 315, 'left top': 315 };
const STOP = /^(#[0-9a-f]{3,8}|(?:rgb|hsl)a?\([^()]*\)|[a-z]+)(?:\s+(-?[\d.]+)%)?$/i;

/** The line and colours of a `linear-gradient(…)` over a box, as CSS lays it;
 *  null for anything else: a radial one, or words this does not know. */
export function parseGradient(css: string, width: number, height: number): Gradient | null {
  const inner = css.trim().match(/^linear-gradient\((.*)\)$/i)?.[1];
  if (!inner) return null;
  const parts = inner.split(/,(?![^(]*\))/).map((p) => p.trim());
  let angle = 180;
  const turned = parts[0].match(/^(-?[\d.]+)deg$/i);
  const side = parts[0].match(/^to\s+(.+)$/i);
  if (turned) angle = Number(turned[1]);
  else if (side) angle = SIDES[side[1].toLowerCase().replace(/\s+/g, ' ')] ?? NaN;
  if (turned || side) parts.shift();
  if (!Number.isFinite(angle) || parts.length < 2) return null;

  const read = parts.map((p) => p.match(STOP));
  if (read.some((m) => !m)) return null;
  const at = read.map((m) => (m![2] === undefined ? null : Number(m![2]) / 100));
  at[0] ??= 0;
  at[at.length - 1] ??= 1;
  // Those without a place stand evenly between their neighbours.
  for (let i = 1; i < at.length; i++) {
    if (at[i] !== null) continue;
    const next = at.findIndex((v, k) => k > i && v !== null);
    at[i] = at[i - 1]! + (at[next]! - at[i - 1]!) / (next - i + 1);
  }

  const turn = (angle * Math.PI) / 180;
  const [dx, dy] = [Math.sin(turn), -Math.cos(turn)];
  const half = (Math.abs(width * dx) + Math.abs(height * dy)) / 2;
  const round = (n: number) => Math.round(n * 1000) / 1000 + 0;
  return {
    x1: round(width / 2 - dx * half),
    y1: round(height / 2 - dy * half),
    x2: round(width / 2 + dx * half),
    y2: round(height / 2 + dy * half),
    stops: read.map((m, i) => ({ offset: round(at[i]!), color: m![1] })),
  };
}
