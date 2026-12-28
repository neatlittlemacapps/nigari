import { useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type ReactNode } from 'react';
import { Tabs as BaseTabs } from '@base-ui/react/tabs';
import { cva } from 'class-variance-authority';
import { Button } from './Button';

// A row of tabs over one panel (spec 033, T050), from Base UI's tabs: the
// views of a database embed. Base UI gives the roles, the arrow keys along
// the row and the panel's name; the panel shows `children`, what the caller
// draws for the open tab. The open tab is marked by a background, the others
// are muted (mockup D3).
//
// A tab can have a menu (spec 035, T045; mockup approved 2026-12-27): the
// open tab opens it when it is pressed again and shows an arrow for that; any
// tab opens it on a right click or Shift+F10. The tab is the button itself: a
// second one inside it, or between the tabs, is nothing a tab list may hold.
//
// Owns its look: no className or style from where it is used.

export type TabItem = {
  value: string;
  /** Already translated, or a name somebody gave. */
  label: string;
};

export type TabsProps = {
  /** What the row switches between, already translated (read out). */
  label: string;
  items: TabItem[];
  value: string;
  onValueChange: (value: string) => void;
  /** A tab's menu. `anchor` is the tab; `hint` says what a second press does. */
  menu?: { hint: string; open: (value: string, anchor: HTMLElement) => void };
  /** A + after the last tab: another one. */
  add?: { label: string; onAdd: (at: HTMLElement) => void };
  /** After the tabs: something about the whole row. */
  after?: ReactNode;
  /** At the end of the row, beside the tabs: a screen's main button. */
  end?: ReactNode;
  /** Between lines of text, where buttons on every table would shout: `add`
   *  and `end` show while the pointer or the focus is in here (also in a menu
   *  opened from it), and always where nothing hovers. */
  quiet?: boolean;
  /** With `quiet`: stands in the place of `end` until that shows. */
  resting?: ReactNode;
  children: ReactNode;
};

const tab = cva(
  [
    'flex shrink-0 items-center gap-100 h-button-height-sm px-button-padding-x-sm rounded-button text-sm whitespace-nowrap cursor-pointer',
    'focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus',
  ],
  {
    variants: {
      on: { true: 'bg-hover text-text-default', false: 'text-text-muted hover:text-text-default' },
    },
  },
);

// Whichever way the Tab key comes in, a tab or the panel has the focus before
// one of these, and that shows them.
const quietly = cva('flex shrink-0', { variants: { shown: { true: '', false: 'invisible pointer-coarse:visible' } } });

/** The tab that shows `value`, to open something at it. `within`: of the tabs
 *  in there; two rows of them can hold the same one. */
export const tabOf = (value: string, within: ParentNode = document) => [...within.querySelectorAll<HTMLElement>('[data-tab]')].find((t) => t.dataset.tab === value) ?? null;

export function Tabs({ label, items, value, onValueChange, menu, add, after, end, quiet = false, resting, children }: TabsProps) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const shown = !quiet || hovered || focused;
  const list = useRef<HTMLDivElement>(null);
  // The open tab in sight, in a row wider than its place. Not scrollIntoView:
  // that would scroll the page as well.
  useLayoutEffect(() => {
    const row = list.current;
    const open = row?.querySelector<HTMLElement>('[aria-selected=true]');
    if (!row || !open) return;
    const [r, o] = [row.getBoundingClientRect(), open.getBoundingClientRect()];
    if (o.left < r.left) row.scrollLeft -= r.left - o.left;
    else if (o.right > r.right) row.scrollLeft += o.right - r.right;
  }, [value, items.length]);
  // The page's own enter and leave, not React's: for React the pointer on a
  // menu opened from in here is still in here, and a menu that closes under it
  // says nothing, so the toolbar stayed until the pointer had come and gone.
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = root.current;
    if (!quiet || !el) return;
    const enter = () => setHovered(true);
    const leave = () => setHovered(false);
    el.addEventListener('pointerenter', enter);
    el.addEventListener('pointerleave', leave);
    return () => {
      el.removeEventListener('pointerenter', enter);
      el.removeEventListener('pointerleave', leave);
      leave();
    };
  }, [quiet]);
  return (
    <BaseTabs.Root
      ref={root}
      value={value}
      onValueChange={(v) => onValueChange(String(v))}
      {...(quiet && {
        // React's: what a menu or a panel opened from in here does counts,
        // wherever on the page it is drawn.
        onFocus: () => setFocused(true),
        // On its way to something else in here it has not left. Hiding in
        // between takes the button away as it gets the focus, and that is lost.
        onBlur: (e: FocusEvent<HTMLElement>) => !e.currentTarget.contains(e.relatedTarget) && setFocused(false),
      })}
    >
      <div className="flex items-center justify-between gap-200">
        <div className="flex min-w-0 items-center gap-100">
          <BaseTabs.List ref={list} aria-label={label} className="flex min-w-0 gap-50 overflow-x-auto">
            {items.map((item) => (
              <BaseTabs.Tab
                key={item.value}
                value={item.value}
                data-tab={item.value}
                className={tab({ on: item.value === value })}
                aria-haspopup={menu ? 'menu' : undefined}
                aria-description={menu && item.value === value ? menu.hint : undefined}
                onClick={(e) => {
                  if (item.value === value) menu?.open(value, e.currentTarget as HTMLElement);
                }}
                onContextMenu={(e) => {
                  if (!menu) return;
                  e.preventDefault();
                  menu.open(item.value, e.currentTarget as HTMLElement);
                }}
                onKeyDown={(e) => {
                  if (!menu || !(e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey))) return;
                  e.preventDefault();
                  menu.open(item.value, e.currentTarget as HTMLElement);
                }}
              >
                {item.label}
                {menu && item.value === value && (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className="size-button-icon-size-sm text-text-muted">
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                )}
              </BaseTabs.Tab>
            ))}
          </BaseTabs.List>
          {add && (
            <span className={quietly({ shown })}>
              <Button
                emphasis="low"
                size="sm"
                label={add.label}
                onClick={(e) => add.onAdd(e.currentTarget as HTMLElement)}
                icon={
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" className="size-button-icon-size-sm">
                    <path d="M12 5v14M5 12h14" />
                  </svg>
                }
              />
            </span>
          )}
          {after && <span className="flex shrink-0">{after}</span>}
        </div>
        {end && (
          <div className="relative flex shrink-0">
            {resting && !shown && <div className="absolute inset-y-0 right-0 flex items-center pointer-coarse:hidden">{resting}</div>}
            <div className={quietly({ shown })}>{end}</div>
          </div>
        )}
      </div>
      <BaseTabs.Panel value={value} className="mt-100 focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus">
        {children}
      </BaseTabs.Panel>
    </BaseTabs.Root>
  );
}
