import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Dialog } from '@base-ui/react/dialog';
import { cva } from 'class-variance-authority';

// A box for finding something by typing (spec 034, T005; mockup C4): search
// (Ctrl+K) and the trash. A dialog near the top of the screen, from Base
// UI's: focus goes to the field, Escape or a press beside it closes it, and
// focus goes back where it was.
//
// Two forms, by whether rows carry actions:
// - without (search), a listbox the field drives, as a combobox: ↑ ↓ move
//   the active row (aria-activedescendant, so focus stays in the field and
//   typing goes on), Enter picks it, a press picks any row;
// - with `actions` (the trash), a list of rows, each a button that picks it
//   and the row's own buttons (restore, delete for ever): ↑ ↓ move focus
//   between the rows' first buttons, Tab reaches the rest. A listbox may hold
//   options only, and an option may hold no button.
//
// The list scrolls inside the box; the box is never taller than the screen
// less a margin. Owns its look: no className or style from where it is used.

export type SearchRow = {
  id: string;
  /** Already translated where it is a placeholder ("Untitled"). */
  title: string;
  icon?: ReactNode;
  /** Muted, after the title: where it lives ("in Projects / Q4"). */
  hint?: string;
  /** Muted, at the row's end: when it happened, already formatted. Apart
   *  from the hint because it is short and never cut: at the end of a hint
   *  it was the first thing a phone lost (#1474). */
  time?: string;
};

export type SearchKey = {
  /** The key as shown ("↑↓", "Enter", "Esc"). */
  keys: string;
  /** What it does, already translated. */
  label: string;
};

export type SearchBoxProps = {
  open: boolean;
  onClose: () => void;
  /** The dialog's name and the field's label, already translated. */
  label: string;
  placeholder: string;
  query: string;
  onQueryChange: (query: string) => void;
  rows: SearchRow[];
  onPick: (id: string) => void;
  /** Over the list ("Recently opened"), already translated. */
  heading?: string;
  /** Shown when there is no row, already translated. */
  empty: string;
  /** The row's own buttons (the trash): the list form. */
  actions?: (row: SearchRow) => ReactNode;
  /** The key hints along the foot. */
  keys?: SearchKey[];
  /** On a phone: rows a finger can hit. */
  touch?: boolean;
};

const rowLook = cva('flex w-full cursor-pointer items-center gap-200 rounded-md px-200 text-left text-md text-text-default outline-none', {
  variants: {
    // A phone's rows are a finger high (44 px), as its menus' are.
    touch: { true: 'h-button-height-finger', false: 'h-button-height-md' },
    active: { true: 'bg-hover', false: 'hover:bg-hover' },
    // The list form's row button: shares the row with its actions, and is
    // reached by focus, so it shows the ring.
    button: {
      true: 'min-w-0 focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus',
      false: '',
    },
  },
});

const optionId = (id: string) => `search-row-${id}`;

export function SearchBox({ open, onClose, label, placeholder, query, onQueryChange, rows, onPick, heading, empty, actions, keys, touch = false }: SearchBoxProps) {
  const [active, setActive] = useState(0);
  const field = useRef<HTMLInputElement>(null);
  const picks = useRef<(HTMLElement | null)[]>([]);
  const listId = 'search-rows';

  // A new list, or the box opened again, starts at its top row: the box
  // stays mounted while closed, and Enter must not pick last time's row.
  useEffect(() => setActive(0), [open, query, rows.length]);
  const at = Math.min(active, rows.length - 1);

  const onFieldKey = (e: KeyboardEvent<HTMLInputElement>) => {
    // Enter that ends an input method's composition (Japanese, Chinese)
    // finishes the word; it picks nothing.
    if (!rows.length || e.nativeEvent.isComposing) return;
    if (actions) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        picks.current[0]?.focus();
      }
      return;
    }
    if (e.key === 'ArrowDown') setActive((at + 1) % rows.length);
    else if (e.key === 'ArrowUp') setActive((at - 1 + rows.length) % rows.length);
    else if (e.key === 'Enter') onPick(rows[at].id);
    else return;
    e.preventDefault();
  };
  const onRowKey = (e: KeyboardEvent<HTMLElement>, i: number) => {
    if (e.key === 'ArrowDown') (picks.current[i + 1] ?? picks.current[i])?.focus();
    else if (e.key === 'ArrowUp') (i === 0 ? field.current : picks.current[i - 1])?.focus();
    else return;
    e.preventDefault();
  };

  const inside = (row: SearchRow) => (
    <>
      {row.icon && <span className="flex size-button-icon-size-md shrink-0 items-center justify-center">{row.icon}</span>}
      {/* The title keeps its width; the hint gives way first. The time
          keeps its own beside them, whatever their length. */}
      <span className="flex w-full min-w-0 items-center gap-200">
        <span className="max-w-full shrink-0 truncate">{row.title}</span>
        {row.hint && <span className="min-w-0 truncate text-sm text-text-muted">{row.hint}</span>}
      </span>
      {row.time && <span className="shrink-0 text-sm text-text-muted">{row.time}</span>}
    </>
  );

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-(--dialog-layer) bg-dialog-backdrop" />
        {/* The popup is a frame the box hangs in: presses on its empty part
            fall through to the backdrop and close it. */}
        <Dialog.Popup initialFocus={field} aria-label={label} className="pointer-events-none fixed inset-x-0 top-600 bottom-600 z-(--dialog-layer) mx-auto flex w-dialog-width-md max-w-full flex-col px-300 outline-none">
          <div className="pointer-events-auto flex max-h-full min-h-0 flex-col overflow-hidden rounded-lg bg-surface-raised text-text-default shadow-overlay">
            <input
              ref={field}
              type="search"
              aria-label={label}
              placeholder={placeholder}
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              onKeyDown={onFieldKey}
              role={actions ? undefined : 'combobox'}
              // The list it drives is there only while it has rows: with
              // none ("No results"), naming it pointed at nothing (axe,
              // 4.1.2; ux-ui-audit).
              aria-expanded={actions ? undefined : rows.length > 0}
              aria-controls={!actions && rows.length ? listId : undefined}
              aria-activedescendant={!actions && rows.length ? optionId(rows[at].id) : undefined}
              autoComplete="off"
              className="h-button-height-finger w-full shrink-0 border-b-(length:--border-width-hairline) border-border-default bg-transparent px-300 font-sans text-md text-text-default placeholder:text-text-muted focus:outline-none"
            />
            <div className="min-h-0 overflow-y-auto p-100">
              {heading && rows.length > 0 && <p className="m-0 px-200 py-100 text-xs text-text-muted">{heading}</p>}
              {rows.length === 0 && <p className="m-0 px-200 py-200 text-sm text-text-muted">{empty}</p>}
              {rows.length > 0 && !actions && (
                <div id={listId} role="listbox" aria-label={heading ?? label}>
                  {rows.map((row, i) => (
                    <div
                      key={row.id}
                      id={optionId(row.id)}
                      role="option"
                      aria-selected={i === at}
                      className={rowLook({ active: i === at, button: false, touch })}
                      onMouseMove={() => i !== at && setActive(i)}
                      onClick={() => onPick(row.id)}
                    >
                      {inside(row)}
                    </div>
                  ))}
                </div>
              )}
              {rows.length > 0 && actions && (
                <ul aria-label={heading ?? label} className="m-0 list-none p-0">
                  {rows.map((row, i) => (
                    <li key={row.id} className="flex items-center gap-100">
                      <button
                        type="button"
                        ref={(el) => {
                          picks.current[i] = el;
                        }}
                        className={rowLook({ active: false, button: true, touch })}
                        onKeyDown={(e) => onRowKey(e, i)}
                        onClick={() => onPick(row.id)}
                      >
                        {inside(row)}
                      </button>
                      {/* Held at their size: a long title gives way, not the
                          buttons (a finger's 44 px fell to 35 on a phone). */}
                      <span className="flex shrink-0 items-center gap-50">{actions(row)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {keys && keys.length > 0 && (
              <div className="flex shrink-0 flex-wrap gap-300 border-t-(length:--border-width-hairline) border-border-default px-300 py-150 text-xs text-text-muted">
                {keys.map((k) => (
                  <span key={k.keys} className="flex items-center gap-100">
                    <kbd className="rounded-sm bg-hover px-100 font-sans text-text-default">{k.keys}</kbd>
                    {k.label}
                  </span>
                ))}
              </div>
            )}
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
