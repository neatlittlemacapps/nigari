import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Menu as BaseMenu } from '@base-ui/react/menu';
import { Dialog } from '@base-ui/react/dialog';
import { cva } from 'class-variance-authority';

// A list of commands that takes focus (spec 033, T060; the block menu, mockup
// approved 2026-12-10). The arrow keys move through it, Enter runs an item,
// Escape closes it. Not OptionList: that one leaves focus in the editor while
// the person types to filter; a menu is opened to choose, and nothing is
// typed meanwhile.
//
// Two forms, one set of items:
// - beside a point on the screen (`anchor`), from Base UI's menu, with
//   submenus that open to the side;
// - with `sheet`, a sheet along the bottom of a phone's screen, from Base
//   UI's dialog: rows a finger can hit (the finger height, 44px, as the
//   phone toolbar's buttons: #1380), and a submenu that replaces the rows
//   with its own, under a Back row. A popup beside a point
//   would open under the person's thumb and off the narrow screen.
//
// Focus goes into it on opening. On closing it goes nowhere on its own
// (`onClose` says how it closed): the editor that opened it puts the caret
// back in the block it was opened for.
//
// Owns its look: no className or style from where it is used.

const Sheet = createContext<null | { open: (key: string, label: string) => void; close: () => void }>(null);

export type MenuProps = {
  open: boolean;
  /** Closed by Escape, a press outside, or an item that ran. */
  /** How it closed: Escape, a press or focus outside it, or anything else
   *  (an item that ran and closed it). */
  onClose: (by: 'escape' | 'outside' | 'other') => void;
  /** Once it has finished closing and left the page: the moment focus can
   *  go back to where it was opened from. Before that, the closing popup
   *  still holds focus and takes it back. */
  onClosed?: () => void;
  /** Where it hangs (a handle's rectangle), read when it is placed. Unused
   *  by a sheet. */
  anchor: () => DOMRect | null;
  /** On a phone. */
  sheet?: boolean;
  /** Its accessible name, already translated. */
  label: string;
  /** The muted line at the top: what it acts on ("Text", "3 blocks"). */
  title?: string;
  /** In a sheet: the label of the row that leaves a submenu, translated. */
  backLabel: string;
  /** In a sheet opened from another one: a Back row above its first rows. */
  onBack?: () => void;
  children: ReactNode;
};

// The keyboard's item also gets the focus ring (T065's audit): the hover
// tint alone is 1.09:1 against the menu (1.4.11 asks 3:1). Offset and width
// together (4 px) fit the menu's padding (p-100), so its edge cuts nothing.
const item = cva('flex w-full items-center gap-200 rounded-sm px-150 text-left outline-none data-highlighted:bg-hover focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus focus-visible:outline-offset-(length:--focus-offset)', {
  variants: {
    danger: { true: 'text-danger', false: 'text-text-default' },
    // Not shrunk where a long menu scrolls instead.
    touch: { true: 'h-button-height-finger shrink-0 text-md', false: 'h-button-height-md shrink-0 text-md' },
    disabled: { true: 'cursor-default opacity-(--button-disabled-opacity)', false: 'cursor-pointer' },
  },
  defaultVariants: { disabled: false },
});

const closedBy = (reason: string): 'escape' | 'outside' | 'other' =>
  reason === 'escape-key' ? 'escape' : reason === 'outside-press' || reason === 'focus-out' ? 'outside' : 'other';

export function Menu({ open, onClose, onClosed, anchor, sheet, label, title, backLabel, onBack, children }: MenuProps) {
  // The sheet's open submenu, by its key; null shows the first rows. Its
  // label is the title meanwhile: what the rows are for.
  const [sub, setSub] = useState<{ key: string; label: string } | null>(null);
  // A sheet opens on its first rows: the caller may close it itself (an
  // item that ran), which Base UI does not report through onOpenChange, so
  // the open submenu is forgotten whenever it closes.
  useEffect(() => {
    if (!open) setSub(null);
  }, [open]);
  if (sheet) {
    return (
      <Dialog.Root
        open={open}
        onOpenChange={(next, details) => {
          if (next) return;
          setSub(null);
          onClose(closedBy(details.reason));
        }}
        onOpenChangeComplete={(o) => {
          if (!o) onClosed?.();
        }}
      >
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-(--dialog-layer) bg-dialog-backdrop" />
          <Dialog.Popup
            aria-label={label}
            finalFocus={false}
            className="fixed inset-x-0 bottom-0 z-(--dialog-layer) flex max-h-full flex-col overflow-y-auto rounded-t-lg bg-surface-raised p-100 pb-300 text-text-default shadow-overlay"
          >
            {/* A plain line, not Dialog.Title: a title would name the sheet
                (aria-labelledby wins over aria-label), and a screen reader
                would hear "Text" where the pointer form says "Block menu". */}
            {(sub || title) && <div className="px-150 pt-50 pb-100 text-sm text-text-muted">{sub?.label ?? title}</div>}
            <Sheet.Provider value={{ open: (key, label) => setSub({ key, label }), close: () => setSub(null) }}>
              <div role="menu" aria-label={label} className="flex flex-col">
                {sub ? (
                  <SubRows which={sub.key} backLabel={backLabel}>
                    {children}
                  </SubRows>
                ) : (
                  <>
                    {onBack && <BackRow label={backLabel} onBack={onBack} />}
                    {children}
                  </>
                )}
              </div>
            </Sheet.Provider>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    );
  }
  const virtual = { getBoundingClientRect: () => anchor() ?? new DOMRect(-9999, -9999, 0, 0) };
  return (
    <BaseMenu.Root
      open={open}
      modal={false}
      onOpenChange={(next, details) => {
        if (!next) onClose(closedBy(details.reason));
      }}
      onOpenChangeComplete={(o) => {
        if (!o) onClosed?.();
      }}
    >
      <BaseMenu.Portal>
        <BaseMenu.Positioner anchor={virtual} side="bottom" align="start" sideOffset={4} collisionPadding={8} className="z-(--popover-layer)">
          <BaseMenu.Popup aria-label={label} finalFocus={false} className="flex w-popover-width flex-col rounded-lg bg-surface-raised p-100 text-text-default shadow-overlay outline-none">
            {title && <div className="px-150 pt-50 pb-100 text-sm text-text-muted">{title}</div>}
            {children}
          </BaseMenu.Popup>
        </BaseMenu.Positioner>
      </BaseMenu.Portal>
    </BaseMenu.Root>
  );
}

// In a sheet, a submenu's rows stand in for the first rows: the children are
// walked for the MenuSubmenu whose key is open, and its own children shown.
function SubRows({ which, backLabel, children }: { which: string; backLabel: string; children: ReactNode }) {
  const sheet = useContext(Sheet);
  return (
    <SubFilter.Provider value={which}>
      <BackRow label={backLabel} onBack={() => sheet?.close()} />
      {children}
    </SubFilter.Provider>
  );
}

const BackRow = ({ label, onBack }: { label: string; onBack: () => void }) => (
  <>
    <button type="button" role="menuitem" className={item({ danger: false, touch: true })} onClick={onBack}>
      <span aria-hidden="true" className="flex size-menu-icon-size items-center justify-center text-text-muted">
        ‹
      </span>
      <span className="mr-auto min-w-0 truncate">{label}</span>
    </button>
    <div role="separator" className={separator} />
  </>
);

// Set while a sheet shows one submenu's rows: every other item hides.
const SubFilter = createContext<string | null>(null);

export type MenuItemProps = {
  /** The function's icon (menuIcons.tsx in the editor). */
  icon: ReactNode;
  /** Already translated. */
  label: string;
  /** A keyboard shortcut, shown muted at the right edge on a pointer. */
  hint?: string;
  /** A ticked choice: the current kind among the kinds a block can become.
   *  Given at all (true or false), the item is a choice and says whether it
   *  is ticked (#1469): a radio among values, or a checkbox with `multiple`. */
  checked?: boolean;
  /** Several can be ticked at once (reactions): a checkbox, not a radio. */
  multiple?: boolean;
  danger?: boolean;
  /** The menu stays: one of several ticks set one after the other. In a sheet
   *  the caller closes it, or does not. */
  keepOpen?: boolean;
  /** Shown, but it cannot be done now (Move left on the first of a row). */
  disabled?: boolean;
  onClick: () => void;
};

export function MenuItem({ icon, label, hint, checked, multiple, danger, keepOpen, disabled, onClick }: MenuItemProps) {
  // The tick alone is drawn for the eye (aria-hidden); the role and
  // aria-checked say it to a screen reader (#1469).
  const choice = checked === undefined ? {} : { role: multiple ? 'menuitemcheckbox' : 'menuitemradio', 'aria-checked': checked };
  const sheet = useContext(Sheet);
  const filter = useContext(SubFilter);
  const inSub = useContext(InSub);
  if (sheet) {
    // The first rows hide while a submenu shows, and a submenu's rows hide
    // until it does.
    if ((filter === null) !== (inSub === null) || (filter !== null && inSub !== filter)) return null;
    return (
      <button type="button" role="menuitem" {...choice} aria-disabled={disabled || undefined} className={item({ danger: !!danger, touch: true, disabled: !!disabled })} onClick={disabled ? undefined : onClick}>
        <Icon>{icon}</Icon>
        <span className="mr-auto min-w-0 truncate">{label}</span>
        {checked && <Tick />}
      </button>
    );
  }
  return (
    <BaseMenu.Item {...choice} closeOnClick={!keepOpen} disabled={disabled} className={item({ danger: !!danger, touch: false, disabled: !!disabled })} onClick={onClick}>
      <Icon>{icon}</Icon>
      <span className="mr-auto min-w-0 truncate">{label}</span>
      {hint && <kbd className="shrink-0 font-mono text-xs text-text-muted">{hint}</kbd>}
      {checked && <Tick />}
    </BaseMenu.Item>
  );
}

// Which submenu an item sits in, for the sheet's filter.
const InSub = createContext<string | null>(null);

export type MenuSubmenuProps = {
  /** Names it among its siblings, for the sheet. */
  id: string;
  icon: ReactNode;
  label: string;
  /** What is set in it now ("4 of 6", "Side peek"), muted at the end. */
  value?: string;
  /** As many items as somebody made (a database's properties): it scrolls
   *  beyond a list's height. */
  long?: boolean;
  children: ReactNode;
};

const subPopup = cva('flex w-popover-width flex-col rounded-lg bg-surface-raised p-100 text-text-default shadow-overlay outline-none', {
  variants: { long: { true: 'max-h-popover-list-height overflow-y-auto', false: '' } },
});

export function MenuSubmenu({ id, icon, label, value, long, children }: MenuSubmenuProps) {
  const sheet = useContext(Sheet);
  const filter = useContext(SubFilter);
  if (sheet) {
    if (filter === id) return <InSub.Provider value={id}>{children}</InSub.Provider>;
    if (filter !== null) return null;
    return (
      <button type="button" role="menuitem" aria-haspopup="menu" className={item({ danger: false, touch: true })} onClick={() => sheet.open(id, label)}>
        <Icon>{icon}</Icon>
        <span className="mr-auto min-w-0 truncate">{label}</span>
        {value && <Value>{value}</Value>}
        <Chevron />
      </button>
    );
  }
  return (
    <BaseMenu.SubmenuRoot>
      <BaseMenu.SubmenuTrigger className={item({ danger: false, touch: false })}>
        <Icon>{icon}</Icon>
        <span className="mr-auto min-w-0 truncate">{label}</span>
        {value && <Value>{value}</Value>}
        <Chevron />
      </BaseMenu.SubmenuTrigger>
      <BaseMenu.Portal>
        <BaseMenu.Positioner side="right" align="start" sideOffset={4} collisionPadding={8} className="z-(--popover-layer)">
          <BaseMenu.Popup className={subPopup({ long: !!long })}>
            {children}
          </BaseMenu.Popup>
        </BaseMenu.Positioner>
      </BaseMenu.Portal>
    </BaseMenu.SubmenuRoot>
  );
}

/** A line between groups. */
export function MenuSeparator() {
  const sheet = useContext(Sheet);
  const filter = useContext(SubFilter);
  const inSub = useContext(InSub);
  if (sheet && filter !== null && inSub !== filter) return null;
  return <div role="separator" className={separator} />;
}
const separator = 'mx-100 my-50 h-(--border-width-hairline) shrink-0 bg-border-default';

const Value = ({ children }: { children: string }) => <span className="min-w-0 truncate text-sm text-text-muted">{children}</span>;

function Icon({ children }: { children: ReactNode }) {
  return (
    <span aria-hidden="true" className="flex size-menu-icon-size items-center justify-center text-text-muted">
      {children}
    </span>
  );
}

function Chevron() {
  return (
    <span aria-hidden="true" className="flex text-text-muted">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-menu-icon-size">
        <path d="M9 6l6 6-6 6" />
      </svg>
    </span>
  );
}

function Tick() {
  return (
    <span aria-hidden="true" className="flex text-accent-default">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-menu-icon-size">
        <path d="M5 12l5 5 9-10" />
      </svg>
    </span>
  );
}
