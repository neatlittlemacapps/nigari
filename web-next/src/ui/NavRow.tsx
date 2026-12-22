import { forwardRef, type ReactNode } from 'react';
import { cva } from 'class-variance-authority';

// A row of the sidebar that is a command, not a page (spec 034, T010; mockup
// C1): Search, New page, Trash, the workspace switcher. Full width with its
// icon, label and a muted hint ("Ctrl K") lined up on the tree's left edge,
// which a Button cannot do: a button is centred and as wide as its label.
// The same height as a tree row, so the sidebar reads as one list.
//
// With `menu` it opens one (the workspace switcher): read out as such, drawn
// with a select's arrows, and `expanded` says whether it is open. `current` marks the screen it leads to.
// Owns its look: no className or style from where it is used.

export type NavRowProps = {
  label: string;
  icon?: ReactNode;
  /** Muted, at the right: a shortcut or a count. Already translated. */
  hint?: string;
  /** The screen it leads to is on screen. */
  current?: boolean;
  /** A switch that is on (a tag filtering the notes): read out as pressed,
   *  drawn as the current row is. */
  pressed?: boolean;
  /** It opens a menu; `expanded` whether that menu is open. */
  menu?: boolean;
  expanded?: boolean;
  /** On a phone: a finger's height. */
  touch?: boolean;
  /** Weightier: the workspace's name at the top. */
  strong?: boolean;
  /** A command among a tree's rows (New page): its icon and label stand in
   *  the tree's icon and title columns, after a gap as wide as the tree's
   *  chevron, so the sidebar has one left edge for its text (ux-ui-audit). */
  inTree?: boolean;
  onClick: () => void;
};

const row = cva(
  [
    'flex w-full cursor-pointer items-center gap-100 rounded-md text-left text-text-default hover:bg-hover',
    'focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus',
  ],
  {
    variants: {
      touch: { true: 'h-button-height-finger text-md', false: 'h-button-height-sm text-sm' },
      current: { true: 'bg-active', false: '' },
      strong: { true: 'font-button', false: '' },
      // A tree's row has no padding before its chevron; the others a step.
      inTree: { true: 'pr-100', false: 'px-100' },
    },
  },
);

// The icon's box: a tree's icon size in a tree's columns, else an avatar's.
const iconBox = cva('flex shrink-0 items-center justify-center text-text-muted', {
  variants: { inTree: { true: 'size-button-icon-size-md', false: 'size-button-height-xs' } },
});

// The tree's chevron column (ui/Tree: xs, a finger on touch), left empty.
const gap = cva('shrink-0', {
  variants: { touch: { true: 'w-button-height-finger', false: 'w-button-height-xs' } },
});

export const NavRow = forwardRef<HTMLButtonElement, NavRowProps>(function NavRow(
  { label, icon, hint, current, pressed, menu, expanded, touch = false, strong = false, inTree = false, onClick },
  ref,
) {
  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      aria-current={current ? 'page' : undefined}
      aria-pressed={pressed}
      aria-haspopup={menu ? 'menu' : undefined}
      aria-expanded={menu ? !!expanded : undefined}
      className={row({ touch, current: !!current || !!pressed, strong, inTree })}
    >
      {inTree && <span aria-hidden="true" className={gap({ touch })} />}
      {icon && (
        <span aria-hidden="true" className={iconBox({ inTree })}>
          {icon}
        </span>
      )}
      <span className="min-w-0 truncate">{label}</span>
      {hint && <span className="ml-auto shrink-0 pl-100 text-xs text-text-muted">{hint}</span>}
      {/* A menu's row says so with its arrows, as a select does. */}
      {menu && (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="ml-auto size-button-icon-size-sm shrink-0 text-text-muted">
          <path d="M8 9l4-4 4 4M8 15l4 4 4-4" />
        </svg>
      )}
    </button>
  );
});
