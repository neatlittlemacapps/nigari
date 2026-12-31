import { useEffect, useState } from 'react';
import { cva } from 'class-variance-authority';
import { mdiPath, useMdi } from '../../../web/src/mdiLoader';
import { inkClass } from './hues';
import { parseSymbol } from './symbol';
import { useLucide } from './lucide';

// A stored symbol drawn (spec 033; its own file since spec 034): an emoji, an
// icon in its hue, or an uploaded picture, square (spec 037). Apart from
// IconPicker so the sidebar, which draws every page's icon, does not bring
// the picker's popover, tabs and radio group into the first load (the
// bundle's cap, SC-005). The icon sets themselves load on first use, the
// Material one (2.6 MB) only for a page that has such an icon.
// Owns its look: no className or style from where it is used.

/** line: a line of body text. large: the picture of a card. page: the icon at
 *  the head of a page, web/'s 56 px (a width of that size lends its name: a
 *  token of its own would change tokens.css, see Cover). */
type Size = 'line' | 'large' | 'page';

const emoji = cva('leading-none', { variants: { size: { page: 'text-(length:--comments-panel-page-gutter)', large: 'text-display', line: 'text-lg' } } });
const box = cva('shrink-0', { variants: { size: { page: 'size-comments-panel-page-gutter', large: 'size-600', line: 'size-button-icon-size-md' } } });

export function SymbolGlyph({ value, large = false }: { value: string; large?: boolean | 'page' }) {
  const size: Size = large === 'page' ? 'page' : large ? 'large' : 'line';
  const sym = parseSymbol(value);
  const lucide = useLucide(sym.kind === 'icon');
  const material = useMdi(sym.kind === 'material');
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [value]);
  if (sym.kind === 'emoji') return <span className={emoji({ size })}>{sym.emoji}</span>;
  if (sym.kind === 'none') return null;
  // Until the set is in, or where a picture does not load, an empty box of
  // the same size, so nothing jumps.
  const empty = <span className={box({ size })} />;
  if (sym.kind === 'picture') {
    if (broken) return empty;
    return <img src={sym.src} alt="" draggable={false} onError={() => setBroken(true)} className={`${box({ size })} rounded-sm object-cover`} />;
  }
  const look = [box({ size }), sym.hue ? inkClass[sym.hue] : 'text-text-default'].join(' ');
  if (sym.kind === 'material') {
    const path = material ? mdiPath(sym.name) : undefined;
    if (!path) return empty;
    return (
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={look}>
        <path d={path} />
      </svg>
    );
  }
  const Icon = lucide?.icons[sym.name];
  return Icon ? <Icon className={look} aria-hidden="true" /> : empty;
}
