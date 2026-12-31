import { useEffect, useState, type ReactNode } from 'react';
import { cva } from 'class-variance-authority';
import { GradientFill } from './GradientFill';

// The band across the top of a page (spec 037, T003): an uploaded picture, or
// a gradient. `children` are its buttons, at its lower right (CoverPicker,
// Remove); a reader has none. A picture that does not load leaves a plain
// band, so the page under it does not jump.
//
// 200 px high, and 140 on a phone, as web/'s cover. The heights are borrowed
// from other tokens' names: some of their own would change tokens.css, which every wiki screenshot of web/
// is hashed against, for values web/ writes as literals. Owns its look: no
// className or style from where it is used.

/** What a page stores: an address, or "gradient:" and the CSS of one. */
export const gradientOf = (cover: string) => (cover.startsWith('gradient:') ? cover.slice('gradient:'.length) : null);

const band = cva('relative w-full overflow-hidden bg-surface-sidebar', { variants: { finger: { true: 'h-file-list-chip-max', false: 'h-chart-height-small' } } });

// Seen while the pointer is over the cover or the keyboard is in them, as in
// web/, and always on touch, which has no hover. Transparent and not
// `invisible`: Tab has to reach them. --space-0 for its value, 0.
const tools = cva('absolute right-300 bottom-200 flex gap-50 rounded-md bg-surface-raised p-50 shadow-overlay', { variants: { shown: { true: '', false: 'opacity-(--space-0)' } } });

export type CoverProps = {
  value: string;
  /** On a phone. */
  finger?: boolean;
  /** Without a mouse: its buttons always show. */
  touch?: boolean;
  children?: ReactNode;
};

export function Cover({ value, finger = false, touch = false, children }: CoverProps) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [value]);
  const [over, setOver] = useState(false);
  const [focus, setFocus] = useState(false);
  const gradient = gradientOf(value);
  return (
    <div data-cover className={band({ finger })} onPointerEnter={() => setOver(true)} onPointerLeave={() => setOver(false)}>
      {gradient !== null ? (
        <GradientFill css={gradient} shape="band" />
      ) : (
        !broken && <img src={value} alt="" draggable={false} onError={() => setBroken(true)} className="absolute inset-0 size-full object-cover" />
      )}
      {children && (
        <div className={tools({ shown: finger || touch || over || focus })} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}>
          {children}
        </div>
      )}
    </div>
  );
}
