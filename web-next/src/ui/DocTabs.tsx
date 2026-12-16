import type { ReactNode } from 'react';
import { cva } from 'class-variance-authority';

// The row of open pages above the top bar (spec 034, T006; mockup C2), as
// web/'s tab bar: each tab opens its page, its × closes it, a middle click
// closes it too. The page on screen is marked (aria-current). A row too long
// for the window scrolls sideways; it never wraps.
//
// Not ui/Tabs: those switch a panel under them (a tablist); these are links
// between pages, each with a button of its own, so a list of buttons.
//
// Owns its look: no className or style from where it is used.

export type DocTab = {
  id: string;
  /** Already translated where it is a placeholder ("Untitled"). */
  title: string;
  icon?: ReactNode;
};

export type DocTabsProps = {
  /** The row's name, read out ("Open pages"). Already translated. */
  label: string;
  tabs: DocTab[];
  current?: string;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  /** The × button's name, with the page's title, already translated. */
  closeLabel: (title: string) => string;
};

const tab = cva('flex h-button-height-sm max-w-popover-width shrink-0 items-center gap-50 rounded-button pl-button-padding-x-sm pr-50 text-sm', {
  variants: {
    on: { true: 'bg-active text-text-default', false: 'text-text-muted hover:bg-hover hover:text-text-default' },
  },
});

const X = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="size-button-icon-size-sm">
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);

export function DocTabs({ label, tabs, current, onSelect, onClose, closeLabel }: DocTabsProps) {
  return (
    <ul aria-label={label} className="m-0 flex list-none gap-50 overflow-x-auto p-50">
      {tabs.map((t) => (
        <li
          key={t.id}
          className={tab({ on: t.id === current })}
          onAuxClick={(e) => {
            if (e.button !== 1) return;
            e.preventDefault();
            onClose(t.id);
          }}
        >
          <button
            type="button"
            aria-current={t.id === current ? 'page' : undefined}
            className="flex min-w-0 cursor-pointer items-center gap-100 rounded-sm text-inherit focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus"
            onClick={() => onSelect(t.id)}
          >
            {t.icon && <span className="flex size-button-icon-size-sm shrink-0 items-center justify-center">{t.icon}</span>}
            <span className="truncate">{t.title}</span>
          </button>
          <button
            type="button"
            aria-label={closeLabel(t.title)}
            className="flex size-button-height-xs shrink-0 cursor-pointer items-center justify-center rounded-sm text-text-muted hover:bg-hover hover:text-text-default focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus"
            onClick={() => onClose(t.id)}
          >
            {X}
          </button>
        </li>
      ))}
    </ul>
  );
}
