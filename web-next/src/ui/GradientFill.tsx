import { useId } from 'react';
import { parseGradient } from './gradient';

// A cover's gradient, filling the box it is in (spec 036, T025; its own file
// since spec 037, as a card, a page's cover and the cover's picker all draw
// one). Drawn as an SVG: no element here takes a style (check-ui.mjs).
//
// `shape` is the box's rough proportion, which the gradient's angle is laid
// over: a card's picture, a page's wide band, a small swatch. Owns its look:
// no className or style from where it is used.

const BOX = { card: [16, 9], band: [24, 5], swatch: [3, 2] } as const;

/** Whether there is a gradient to draw in it. */
export const isGradient = (css: string) => parseGradient(css, 16, 9) !== null;

export function GradientFill({ css, shape }: { css: string; shape: keyof typeof BOX }) {
  const id = useId();
  const [width, height] = BOX[shape];
  const gradient = parseGradient(css, width, height);
  if (!gradient) return null;
  const { stops, ...line } = gradient;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 size-full">
      <linearGradient id={id} gradientUnits="userSpaceOnUse" {...line}>
        {stops.map((s, i) => (
          <stop key={i} offset={s.offset} stopColor={s.color} />
        ))}
      </linearGradient>
      <rect width={width} height={height} fill={`url(#${id})`} />
    </svg>
  );
}
