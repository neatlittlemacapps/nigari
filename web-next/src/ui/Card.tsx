import { useEffect, useId, useRef, useState, type MouseEvent, type ReactNode, type SyntheticEvent } from 'react';
import { cva } from 'class-variance-authority';
import { Button } from './Button';
import { parseGradient } from './gradient';
import { parseSymbol } from './symbol';
import { SymbolGlyph } from './SymbolGlyph';
import { useOver } from './useOver';
import { LineEditor } from './ValueEditor';

// A row of a database as a card (spec 036, T007): on a board, and in a gallery.
// Its name opens it, wherever on the card it is pressed; under the name what
// the caller chose to show, coloured values first and then the small facts,
// and a button for the rest, which opens in place.
//
// Whatever is too long ends in "…" within the card, a chip too (#1178); the
// name alone wraps, since it is what the card is about.
//
// Owns its look: no className or style from where it is used. Every string is
// the caller's, already translated.

/** `named`: drawn with its property's name, for a value that says too little
 *  without ("5", a second date). */
export type CardValue = { key: string; label: string; value: ReactNode; named?: boolean };

/** An address, a gradient as CSS writes it, or a stored symbol ('' for none:
 *  the sign of a picture, as also stands where one does not load). */
export type CardPicture = string | { gradient: string } | { symbol: string };

export type CardContent = {
  name: string;
  href: string;
  icon?: ReactNode;
  /** Above the name. */
  picture?: CardPicture;
  /** Values that are changed on the card: each a control of its own, over the
   *  card's link. */
  fields?: readonly CardValue[];
  /** Values drawn as chips, on lines of their own. */
  chips?: readonly CardValue[];
  /** Everything else, small, after them. */
  facts?: readonly CardValue[];
  /** What was left out: "+2 more", and once it is open "Show less". */
  rest?: { more: string; less: string; values: readonly CardValue[] };
};

/** `label` names the field: "Name". */
export type CardNaming = { label: string; value: string; onSave: (name: string) => void; onClose: () => void };

export type CardProps = CardContent & {
  onOpen?: (e: MouseEvent<HTMLAnchorElement>) => void;
  /** ⋯ under the pointer (always there for a finger), a right click, or
   *  Shift+F10. `at` is what it opens at. */
  menu?: { label: string; open: (at: HTMLElement) => void };
  /** Whether `rest` shows. */
  open?: boolean;
  onToggle?: () => void;
  /** On a phone: controls of 44px, larger text. */
  finger?: boolean;
  /** Its name is a field: a new card, or Rename. */
  naming?: CardNaming;
  /** Its page is open beside it. */
  current?: boolean;
  /** Which of its two controls is in the tab order, where the cards together
   *  are one Tab stop (Board; a Gallery sees to all of them itself). */
  tab?: 'name' | 'more' | 'none';
  /** held: a finger has picked it up. lifted: where a card on its way came
   *  from. carried: the card under the pointer. */
  drag?: 'held' | 'lifted' | 'carried';
};

const box = cva('relative flex min-w-0 flex-col overflow-hidden rounded-lg border-(length:--border-width-hairline) select-none', {
  variants: {
    finger: { true: 'gap-150 pb-300', false: 'gap-200 pb-250' },
    // A finger's name has its own room above it; a picture reaches the edge.
    above: { true: 'pt-250', false: '' },
    look: {
      plain: 'border-border-default bg-surface-raised',
      current: 'border-focus bg-surface-raised',
      held: 'border-focus bg-surface-raised shadow-overlay',
      lifted: 'border-border-default bg-primary-subtle',
      carried: 'border-border-default bg-surface-raised shadow-overlay',
    },
  },
});
const head = cva('flex min-w-0 items-start', { variants: { finger: { true: 'pl-300', false: 'px-300' } } });
// The whole card opens it: the link reaches over all of it, and draws the
// focus there too. What can be pressed besides stands over the link.
const nameLook = cva(
  'flex w-full min-w-0 items-start gap-150 font-button text-text-default outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:border-(length:--focus-width) focus-visible:after:border-focus',
  { variants: { finger: { true: 'min-h-button-height-finger py-250 text-lg', false: 'text-md' } } },
);
const tools = cva('absolute top-100 right-100 flex rounded-md bg-surface-raised', { variants: { on: { true: 'visible', false: 'invisible pointer-coarse:visible' } } });

const Dots = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="size-button-icon-size-md text-text-muted">
    <circle cx="5" cy="12" r="2" />
    <circle cx="12" cy="12" r="2" />
    <circle cx="19" cy="12" r="2" />
  </svg>
);

const values = (list: readonly CardValue[]) =>
  list.map((v) => (
    <span key={v.key} title={v.label} className="flex min-w-0 max-w-full items-center gap-100">
      {v.named && <span className="min-w-0 truncate">{v.label}</span>}
      <span className="flex min-w-0 max-w-full items-center">{typeof v.value === 'string' ? <span className="truncate">{v.value}</span> : v.value}</span>
    </span>
  ));

/** Holds its place while it loads, so the cards under it stay put. */
function Picture({ of }: { of: CardPicture }) {
  const id = useId();
  const [broken, setBroken] = useState<string | null>(null);
  let inside: ReactNode;
  if (typeof of === 'string' && of !== broken) inside = <img src={of} alt="" loading="lazy" draggable={false} onError={() => setBroken(of)} className="absolute inset-0 size-full object-cover" />;
  else {
    const gradient = typeof of === 'object' && 'gradient' in of ? parseGradient(of.gradient, 16, 9) : null;
    if (gradient) {
      const { stops, ...line } = gradient;
      inside = (
        <svg viewBox="0 0 16 9" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 size-full">
          <linearGradient id={id} gradientUnits="userSpaceOnUse" {...line}>
            {stops.map((s, i) => (
              <stop key={i} offset={s.offset} stopColor={s.color} />
            ))}
          </linearGradient>
          <rect width="16" height="9" fill={`url(#${id})`} />
        </svg>
      );
    } else {
      const symbol = typeof of === 'object' && 'symbol' in of ? of.symbol : '';
      inside = (
        <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center bg-surface-sidebar text-text-muted">
          {/* An uploaded icon is not drawn here yet (symbol.ts). */}
          {parseSymbol(symbol).kind === 'none' ? (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="size-400">
              <path d="M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15 9h.01" />
            </svg>
          ) : (
            <SymbolGlyph value={symbol} large />
          )}
        </span>
      );
    }
  }
  return (
    <div className="relative">
      <svg viewBox="0 0 16 9" aria-hidden="true" className="block w-full" />
      {inside}
    </div>
  );
}

export function Card({ name, href, icon, picture, fields = [], chips = [], facts = [], rest, onOpen, menu, open = false, onToggle, finger = false, naming, current, tab, drag }: CardProps) {
  const root = useRef<HTMLDivElement>(null);
  const over = useOver(root, { touchStays: true });
  const small = open && rest ? [...facts, ...rest.values] : facts;
  // At the name, which can take the focus back when the menu closes: ⋯ is gone
  // by then.
  const link = useRef<HTMLAnchorElement>(null);
  // Enter or Escape in the field: the focus goes back to the name.
  const back = useRef(false);
  useEffect(() => {
    if (naming || !back.current) return;
    back.current = false;
    link.current?.focus();
  }, [naming]);
  const showMenu = (e: SyntheticEvent<HTMLElement>) => {
    // A right click in the field is the browser's, and so is one in what a
    // value opened: drawn elsewhere on the page, it is in here for React.
    if (!menu || naming || !e.currentTarget.contains(e.target as Node)) return;
    e.preventDefault();
    menu.open(link.current!);
  };
  return (
    <div
      ref={root}
      className={box({ finger, above: !finger && picture === undefined, look: drag ?? (current ? 'current' : 'plain') })}
      aria-current={current || undefined}
      onContextMenu={showMenu}
      onKeyDown={(e) => {
        if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) showMenu(e);
      }}
    >
      {picture !== undefined && <Picture of={picture} />}
      <div className={head({ finger })}>
        {naming ? (
          <LineEditor
            kind="name"
            label={naming.label}
            value={naming.value}
            finger={finger}
            onSave={naming.onSave}
            onClose={(key) => {
              back.current = key;
              naming.onClose();
            }}
          />
        ) : (
          <a ref={link} href={href} draggable={false} data-holds="" tabIndex={tab && (tab === 'name' ? 0 : -1)} onClick={onOpen} className={nameLook({ finger })}>
            {icon && (
              <span aria-hidden="true" className="flex shrink-0">
                {icon}
              </span>
            )}
            <span className="min-w-0 break-words">{name}</span>
          </a>
        )}
        {menu && finger && !naming && (
          <span className="relative flex shrink-0">
            <Button emphasis="low" size="finger" icon={<Dots />} label={menu.label} tabIndex={tab && -1} onClick={(e) => menu.open(e.currentTarget)} />
          </span>
        )}
      </div>
      {fields.length > 0 && (
        <div className="flex min-w-0 flex-wrap gap-x-150 gap-y-100 px-300">
          {fields.map((f) => (
            // As wide as its value: beside it a press opens the card.
            <span key={f.key} title={f.label} className="relative flex max-w-full min-w-0">
              {f.value}
            </span>
          ))}
        </div>
      )}
      {chips.length > 0 && <div className="flex min-w-0 flex-wrap gap-100 px-300">{values(chips)}</div>}
      {small.length > 0 && <div className="flex min-w-0 flex-wrap items-center gap-x-300 gap-y-100 px-300 text-xs text-text-muted">{values(small)}</div>}
      {rest && onToggle && (
        <div className="flex px-100">
          <span className="relative flex">
            <Button data-more="" emphasis="low" size={finger ? 'finger' : 'xs'} aria-expanded={open} tabIndex={tab && (tab === 'more' ? 0 : -1)} onClick={onToggle}>
              {open ? rest.less : rest.more}
            </Button>
          </span>
        </div>
      )}
      {/* The mouse's alone, as a table's row has it: the keyboard and a screen
          reader have Shift+F10. */}
      {menu && !finger && !naming && (
        <span className={tools({ on: over })}>
          <Button aria-hidden="true" tabIndex={-1} emphasis="low" size="xs" icon={<Dots />} label={menu.label} onClick={showMenu} />
        </span>
      )}
    </div>
  );
}
