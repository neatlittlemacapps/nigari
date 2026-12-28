import { cva } from 'class-variance-authority';
import { inkClass } from './hues';
import { parseSymbol } from './symbol';
import { useLucide } from './lucide';

// A stored symbol drawn (spec 033; its own file since spec 034): an emoji, or
// a Lucide icon in its hue, at the size of a line of body text. Apart from
// IconPicker so the sidebar, which draws every page's icon, does not bring
// the picker's popover, tabs and radio group into the first load (the
// bundle's cap, SC-005). The icon set itself still loads on first use.
// Owns its look: no className or style from where it is used.

const emoji = cva('leading-none', { variants: { large: { true: 'text-display', false: 'text-lg' } } });

/** Draws a stored symbol at the size of a line of body text; `large`, as the
 *  picture of a card. */
export function SymbolGlyph({ value, large = false }: { value: string; large?: boolean }) {
  const sym = parseSymbol(value);
  const lucide = useLucide();
  if (sym.kind === 'emoji') return <span className={emoji({ large })}>{sym.emoji}</span>;
  if (sym.kind === 'none') return null;
  const Icon = lucide?.icons[sym.name];
  const size = large ? 'size-600' : 'size-button-icon-size-md';
  // Until the set is in, an empty box of the icon's size, so nothing jumps.
  if (!Icon) return <span className={size} />;
  return <Icon className={[size, sym.hue ? inkClass[sym.hue] : 'text-text-default'].join(' ')} aria-hidden="true" />;
}
