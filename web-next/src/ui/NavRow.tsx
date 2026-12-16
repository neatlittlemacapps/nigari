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
  /** It opens a menu; `expanded` whether that menu is open. */
  menu?: boolean;
  expanded?: boolean;
  /** On a phone: a finger's height. */
  touch?: boolean;
  /** Weightier: the workspace's name at the top. */
  strong?: boolean;
  onClick: () => void;
};

const row = cva(
  [
    'flex w-full cursor-pointer items-center gap-100 rounded-md px-100 text-left text-text-default hover:bg-hover',
    'focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus',
  ],
  {
    variants: {
      touch: { true: 'h-button-height-finger text-md', false: 'h-button-height-sm text-sm' },
      current: { true: 'bg-active', false: '' },
      strong: { true: 'font-button', false: '' },
    },
  },
);

export const NavRow = forwardRef<HTMLButtonElement, NavRowProps>(function NavRow(
  { label, icon, hint, current, menu, expanded, touch = false, strong = false, onClick },
  ref,
) {
  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      aria-current={current ? 'page' : undefined}
      aria-haspopup={menu ? 'menu' : undefined}
      aria-expanded={menu ? !!expanded : undefined}
      className={row({ touch, current: !!current, strong })}
    >
      {icon && (
        <span aria-hidden="true" className="flex size-button-height-xs shrink-0 items-center justify-center text-text-muted">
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
