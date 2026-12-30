import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { Popover } from '@base-ui/react/popover';
import { Dialog } from '@base-ui/react/dialog';
import { cva } from 'class-variance-authority';
import { Button } from './Button';
import { Checkbox } from './Checkbox';
import { FileChips } from './FileChips';
import { Meter } from './Meter';

// The parts a database's values are edited with (spec 035, T013 to T015; plan
// R2), the same in a table's cell, on a phone's row and on a row's page:
//
// - EditTrigger: the value as a button that opens its editor;
// - LineEditor: text, a number, a date or a link typed in the value's place;
// - LiveField: the same typed in a panel, and counting as it is typed (a
//   filter's value, T028);
// - EditorPanel: what the longer editors open in, beside the value on a wide
//   screen, a sheet along the bottom of a phone;
// - ChoiceEditor: one or several from a list, found by typing: an option, a
//   person, a row of another database;
// - SavedField: one line in a panel, saved when it is done, not as it is typed;
// - ChecklistEditor and FilesEditor: lists changed in place.
//
// They know nothing of properties or of what is stored: the caller
// (database/EditableValue.tsx) turns a property into these. `finger` makes
// every control 44px high. They own their look: no className or style from
// where they are used, and every string is the caller's, already translated.

const ring = 'focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus';

const trigger = cva(`flex w-full cursor-pointer items-center rounded-sm text-left ${ring}`, {
  variants: {
    // The padding shows on a value of several lines alone: its first line
    // stays level with its name. On a card it is as wide as its value, which
    // can be one short word.
    finger: { true: 'min-h-button-height-finger min-w-button-height-finger py-100', false: 'min-h-button-height-xs min-w-0' },
    align: { start: 'justify-start', end: 'justify-end' },
  },
});

export type EditTriggerProps = {
  /** What a press does: "Edit Status". Names an empty value, describes a
   *  filled one, which is read out itself. */
  label: string;
  /** The value; null when there is none. */
  children: ReactNode;
  /** Opens a panel, and whether it is open. */
  expanded?: boolean;
  finger?: boolean;
  align?: 'start' | 'end';
  /** `pointer`: by a mouse or a finger, not a key. */
  onOpen: (pointer: boolean) => void;
  buttonRef?: RefObject<HTMLButtonElement>;
};

export function EditTrigger({ label, children, expanded, finger = false, align = 'start', onOpen, buttonRef }: EditTriggerProps) {
  const filled = children !== null && children !== undefined;
  return (
    <button
      ref={buttonRef}
      type="button"
      aria-label={filled ? undefined : label}
      aria-description={filled ? label : undefined}
      aria-haspopup={expanded === undefined ? undefined : 'dialog'}
      aria-expanded={expanded}
      className={trigger({ finger, align })}
      // A key's press counts no clicks.
      onClick={(e) => onOpen(e.detail > 0)}
    >
      {children}
    </button>
  );
}

// ---- Typed in place ----

const box = 'w-full min-w-0 rounded-input-cell border-(length:--border-width-hairline) border-border-default bg-surface-default px-100 font-sans text-text-default placeholder:text-text-muted focus:border-accent-default focus:outline-none';
const lineLook = cva(box, {
  variants: {
    // text-lg on a phone: under 16px, iOS zooms the page to the field.
    finger: { true: 'text-lg', false: 'text-sm' },
    // `setting`: beside selects in a panel, as tall as they are.
    kind: { line: '', setting: '', text: 'resize-none' },
    align: { start: 'text-left', end: 'text-right' },
  },
  compoundVariants: [
    { finger: true, kind: 'line', class: 'h-button-height-finger' },
    { finger: false, kind: 'line', class: 'h-button-height-xs' },
    { finger: true, kind: 'setting', class: 'h-button-height-finger' },
    { finger: false, kind: 'setting', class: 'h-button-height-md' },
    // As tall as its text on a phone; in a cell one line, which scrolls.
    { finger: true, kind: 'text', class: 'field-sizing-content min-h-button-height-finger max-h-popover-list-height py-100' },
    { finger: false, kind: 'text', class: 'h-button-height-xs' },
  ],
});

export type LineEditorProps = {
  /** `name`: one line of text, a row's name. */
  kind: 'text' | 'name' | 'number' | 'date' | 'url';
  label: string;
  /** What is stored, as typed: a date as 2026-12-23. */
  value: string;
  finger?: boolean;
  align?: 'start' | 'end';
  /** Opens a date's calendar at once: for who came by mouse or finger. The
   *  calendar takes the keys, so a date typed there would be lost and Enter
   *  would save today. */
  calendar?: boolean;
  onSave: (value: string) => void;
  /** Done, saved or not. `key`: by Enter or Escape, so focus belongs back on
   *  the value; otherwise it has already gone elsewhere. */
  onClose: (key: boolean) => void;
};

/** Enter or leaving saves, Escape leaves the old value. A field taken off the
 *  screen while something is typed in it (its row moved) saves too: what is
 *  typed is never dropped without a word. */
export function LineEditor({ kind, label, value, finger = false, align = 'start', calendar = false, onSave, onClose }: LineEditorProps) {
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const now = useRef({ onSave, onClose });
  now.current = { onSave, onClose };
  const over = useRef(false);
  // What the field made of the stored value (a date with a time is a day in
  // it): only a change to that is somebody's.
  const start = useRef<string>();
  const save = useRef(() => {});
  useLayoutEffect(() => {
    const el = ref.current!;
    over.current = false;
    start.current ??= el.value;
    save.current = () => {
      if (over.current) return;
      over.current = true;
      // Half a number or half a date reads as empty: not a wish to clear it.
      if (el.value !== start.current && !el.validity.badInput) now.current.onSave(el.value);
    };
    el.focus();
    if (kind !== 'date') el.select();
    else if (calendar) {
      try {
        el.showPicker?.();
      } catch {
        /* only a press may open it: the field is there to type in */
      }
    }
    return () => save.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const props = {
    ref,
    'aria-label': label,
    defaultValue: value,
    className: lineLook({ finger, align, kind: kind === 'text' ? 'text' : 'line' }),
    onBlur: () => {
      // The window lost the focus, not the field: the person comes back to it.
      if (document.activeElement === ref.current) return;
      save.current();
      now.current.onClose(false);
    },
    onKeyDown: (e: KeyboardEvent) => {
      if (e.nativeEvent.isComposing) return;
      if (e.key === 'Escape') over.current = true;
      // Shift+Enter is a new line where a text may have several.
      else if (e.key !== 'Enter' || (kind === 'text' && e.shiftKey)) return;
      e.preventDefault();
      save.current();
      now.current.onClose(true);
    },
  };
  if (kind === 'text') return <textarea {...props} rows={1} />;
  return <input {...props} type={kind === 'name' ? 'text' : kind} inputMode={kind === 'number' ? 'decimal' : undefined} step={kind === 'number' ? 'any' : undefined} />;
}

// ---- Typed, and acted on while typing ----

/** How long after the last key what is typed counts: a filter that followed
 *  every letter would ask the server for each. */
const SETTLE_MS = 300;

export type LiveFieldProps = {
  kind: 'text' | 'number' | 'date';
  label: string;
  hint?: string;
  value: string;
  finger?: boolean;
  /** Takes the focus when its panel opens. */
  first?: boolean;
  /** As long as what is kept may be. */
  most?: number;
  /** Beside selects in a panel, as tall as they are. */
  setting?: boolean;
  onChange: (value: string) => void;
};

/** A field whose value counts as it is typed: after a short rest, on Enter, on
 *  leaving it, and when it goes. */
export function LiveField({ kind, label, hint, value, finger = false, first, most, setting = false, onChange }: LiveFieldProps) {
  const [text, setText] = useState(value);
  const now = useRef({ text, value, onChange, timer: 0 });
  now.current.onChange = onChange;
  const save = useRef(() => {
    const cur = now.current;
    window.clearTimeout(cur.timer);
    if (cur.text === cur.value) return;
    cur.value = cur.text;
    cur.onChange(cur.text);
  });
  // Changed from outside while nobody was typing here.
  useEffect(() => {
    const cur = now.current;
    if (cur.text === cur.value) {
      cur.text = value;
      setText(value);
    }
    cur.value = value;
  }, [value]);
  useEffect(() => {
    const leave = save.current;
    return () => leave();
  }, []);
  return (
    <input
      type={kind}
      aria-label={label}
      placeholder={hint}
      autoComplete="off"
      data-first={first ? '' : undefined}
      inputMode={kind === 'number' ? 'decimal' : undefined}
      step={kind === 'number' ? 'any' : undefined}
      max={kind === 'date' ? LAST_DAY : undefined}
      maxLength={most}
      value={text}
      className={lineLook({ finger, kind: setting ? 'setting' : 'line', align: 'start' })}
      onChange={(e) => {
        const cur = now.current;
        setText(e.target.value);
        // Half a number or half a date reads as empty: not a wish to clear it.
        if (e.target.validity.badInput) return;
        cur.text = e.target.value;
        window.clearTimeout(cur.timer);
        cur.timer = window.setTimeout(save.current, SETTLE_MS);
      }}
      onBlur={() => save.current()}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
        e.preventDefault();
        save.current();
      }}
    />
  );
}

// ---- The panel ----

export type EditorPanelProps = {
  open: boolean;
  onClose: () => void;
  /** Once it has left the page and the focus is back where it came from. */
  onClosed?: () => void;
  /** The value it was opened from: where it hangs, and where focus returns. */
  from: RefObject<HTMLElement>;
  /** On a phone. */
  sheet: boolean;
  label: string;
  /** Closes a sheet: "Done". */
  doneLabel: string;
  /** For a panel of several steps (a database's properties): its first line
   *  is the label, with what it belongs to, or the way back a step. A sheet
   *  always has that line. */
  head?: { detail?: string; back?: { label: string; onBack: () => void } };
  /** Which step it shows: the focus follows from one to the next. */
  step?: string;
  /** Under a line at the end, where it stays while the rest scrolls. */
  foot?: ReactNode;
  children: ReactNode;
};

/** The search field takes the focus as it appears, not a moment later: what
 *  is typed right after opening would lose its first letters. Without
 *  scrolling, as the panel has not been placed yet. */
const focusSearch = (popup: HTMLElement | null) => popup?.querySelector<HTMLElement>('[data-first], [role=combobox]')?.focus({ preventScroll: true });

/** A step's focus: back on what the step before was opened from, else where
 *  the panel would open. A sheet takes it itself, or the keyboard would rise. */
function focusStep(popup: HTMLElement, sheet: boolean) {
  const back = popup.querySelector<HTMLElement>('[data-return]');
  if (back) return back.focus();
  if (sheet) return popup.focus();
  focusSearch(popup);
  if (!popup.contains(document.activeElement)) popup.querySelector<HTMLElement>('button')?.focus();
}

/** Tells when the panel has left the page. Base UI's own word for it comes
 *  before it gives the focus back, which then takes it from whatever opened
 *  meanwhile; it does that as the panel is taken down, in a microtask queued
 *  before this one. */
function Leaving({ onGone }: { onGone?: () => void }) {
  const now = useRef(onGone);
  now.current = onGone;
  useEffect(() => () => queueMicrotask(() => now.current?.()), []);
  return null;
}

export function EditorPanel({ open, onClose, onClosed, from, sheet, label, doneLabel, head, step, foot, children }: EditorPanelProps) {
  const popup = useRef<HTMLDivElement>(null);
  // One function for as long as the panel is there: a new one on each draw
  // would take the focus back each time.
  const opened = useCallback((el: HTMLDivElement | null) => {
    (popup as { current: HTMLDivElement | null }).current = el;
    focusSearch(el);
  }, []);
  const was = useRef(step);
  useLayoutEffect(() => {
    if (was.current !== step && open && popup.current) focusStep(popup.current, sheet);
    was.current = step;
  }, [step, open, sheet]);
  const back = head?.back && <Button emphasis="low" size={sheet ? 'finger' : 'sm'} icon={BACK} label={head.back.label} onClick={head.back.onBack} />;
  const end = foot && <div className="mt-100 flex shrink-0 flex-col border-t-(length:--border-width-hairline) border-border-default pt-100">{foot}</div>;
  if (sheet) {
    return (
      <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-(--dialog-layer) bg-dialog-backdrop" />
          <Dialog.Popup
            ref={popup}
            // The sheet, not its search field: that would raise the keyboard
            // over the list it was opened to pick from.
            initialFocus={popup}
            finalFocus={from}
            className="fixed inset-x-0 bottom-0 z-(--dialog-layer) flex max-h-full flex-col rounded-t-lg bg-surface-raised px-200 pt-100 pb-300 text-text-default shadow-overlay outline-none"
          >
            <div className={sheetHead({ back: !!back })}>
              {back}
              <Dialog.Title className="m-0 mr-auto min-w-0 truncate text-md font-button">{label}</Dialog.Title>
              <Button emphasis="low" size="finger" onClick={onClose}>
                {doneLabel}
              </Button>
            </div>
            <div className="flex min-h-0 flex-col overflow-y-auto">{children}</div>
            {end}
            <Leaving onGone={onClosed} />
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    );
  }
  return (
    <Popover.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Popover.Portal>
        <Popover.Positioner anchor={from} side="bottom" align="start" sideOffset={4} collisionPadding={8} className={place({ tall: !!head })}>
          <Popover.Popup
            ref={opened}
            aria-label={label}
            finalFocus={from}
            className="flex min-h-0 w-popover-width flex-col rounded-lg bg-surface-raised p-100 text-text-default shadow-overlay outline-none"
          >
            {head ? (
              <>
                <div className={popoverHead({ back: !!back })}>
                  {back}
                  <h2 className="m-0 mr-auto min-w-0 shrink-0 text-sm font-button">{label}</h2>
                  {head.detail && (
                    <span title={head.detail} className="min-w-0 truncate text-xs text-text-muted">
                      {head.detail}
                    </span>
                  )}
                </div>
                <div className="flex min-h-0 flex-col overflow-y-auto">{children}</div>
              </>
            ) : (
              children
            )}
            {end}
            <Leaving onGone={onClosed} />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

// A panel in steps can be taller than the window. It is kept 8px from the
// window's top, so it ends that much and as much again before its full height.
const place = cva('z-(--popover-layer) flex max-h-full flex-col', { variants: { tall: { true: 'pb-400', false: '' } } });
const sheetHead = cva('flex shrink-0 items-center gap-200', { variants: { back: { true: '', false: 'pl-150' } } });
const popoverHead = cva('flex min-h-button-height-md shrink-0 items-center gap-100 pr-150', { variants: { back: { true: '', false: 'pl-150' } } });

// ---- Choosing ----

export type Choice = { key: string; /** What typing finds it by. */ text: string; content: ReactNode; checked: boolean };
export type ChoiceGroup = { label?: string; choices: Choice[] };

export type ChoiceEditorProps = {
  label: string;
  groups: ChoiceGroup[];
  multiple: boolean;
  /** The field's hint: "Search or create…". */
  searchLabel: string;
  onPick: (key: string) => void;
  /** Offered when no choice is called what was typed. `first`: Enter makes it
   *  even when others match in part. */
  create?: { label: (typed: string) => string; onCreate: (typed: string) => void; first: boolean; /** Not everything typed will do. */ takes?: (typed: string) => boolean };
  /** Takes the whole value away, when there is one. */
  clear?: { label: string; onClear: () => void };
  /** Said when nothing is left: nothing to pick, or nothing found. */
  empty: string;
  /** Past the choices drawn: "120 more. Type to find one." */
  more: (count: number) => string;
  finger?: boolean;
};

/** Drawn at once; the rest is found by typing. Thousands of rows in a list
 *  nobody scrolls cost a second to draw. */
const MOST = 100;
const CREATE = '\u0000create';

const choiceLook = cva('flex cursor-pointer items-center gap-200 rounded-sm px-150', {
  variants: {
    active: { true: 'bg-hover', false: '' },
    finger: { true: 'min-h-button-height-finger text-md', false: 'min-h-button-height-md text-sm' },
  },
});

/** Focus stays in the field; the arrow keys move through the list, which a
 *  screen reader follows by aria-activedescendant. */
export function ChoiceEditor({ label, groups, multiple, searchLabel, onPick, create, clear, empty, more, finger = false }: ChoiceEditorProps) {
  const id = useId();
  const [typed, setTyped] = useState('');
  const [moved, setMoved] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const q = typed.trim().toLowerCase();
  let room = MOST;
  let left = 0;
  const shown = groups
    .map((g) => {
      const found = g.choices.filter((c) => c.text.toLowerCase().includes(q));
      const drawn = found.slice(0, room);
      room -= drawn.length;
      left += found.length - drawn.length;
      return { ...g, choices: drawn };
    })
    .filter((g) => g.choices.length > 0);
  const flat = shown.flatMap((g) => g.choices);
  const exact = groups.flatMap((g) => g.choices).find((c) => c.text.trim().toLowerCase() === q);
  const offered = q && !exact && (create?.takes?.(typed.trim()) ?? true) ? create : undefined;
  const keys = [...flat.map((c) => c.key), ...(offered ? [CREATE] : [])];
  const first = q ? (exact && keys.includes(exact.key) ? exact.key : offered?.first ? CREATE : keys[0]) : undefined;
  const active = moved !== null && keys.includes(moved) ? moved : first;
  const optionId = (key: string) => `${id}-${keys.indexOf(key)}`;

  const pick = (key: string) => {
    if (key === CREATE) offered?.onCreate(typed.trim());
    else onPick(key);
    setTyped('');
    setMoved(null);
  };
  useEffect(() => {
    if (moved !== null) list.current?.querySelector('[data-active]')?.scrollIntoView({ block: 'nearest' });
  }, [moved]);

  const row = (key: string, content: ReactNode, checked?: boolean) => (
    <div
      key={key}
      id={optionId(key)}
      role="option"
      aria-selected={!!checked}
      data-active={key === active || undefined}
      className={choiceLook({ active: key === active, finger })}
      // The field keeps the focus: a press picks, and typing goes on.
      onMouseDown={(e) => e.preventDefault()}
      onMouseMove={() => key !== active && setMoved(key)}
      onClick={() => pick(key)}
    >
      <span className="mr-auto flex min-w-0 items-center">{content}</span>
      {checked && (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-menu-icon-size shrink-0 text-accent-default">
          <path d="M5 12l5 5 9-10" />
        </svg>
      )}
    </div>
  );

  return (
    <div className="flex min-h-0 flex-col gap-100">
      <input
        role="combobox"
        aria-expanded={keys.length > 0}
        aria-controls={keys.length > 0 ? `${id}-list` : undefined}
        aria-autocomplete="list"
        aria-activedescendant={active !== undefined ? optionId(active) : undefined}
        aria-label={`${label}: ${searchLabel}`}
        placeholder={searchLabel}
        autoComplete="off"
        value={typed}
        className={lineLook({ finger, kind: 'line', align: 'start' })}
        onChange={(e) => {
          setTyped(e.target.value);
          setMoved(null);
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          const at = active === undefined ? -1 : keys.indexOf(active);
          if (e.key === 'ArrowDown') setMoved(keys[Math.min(at + 1, keys.length - 1)] ?? null);
          else if (e.key === 'ArrowUp') setMoved(keys[Math.max(at - 1, 0)] ?? null);
          else if (e.key === 'Enter') {
            if (active !== undefined) pick(active);
          } else return;
          e.preventDefault();
        }}
      />
      {keys.length > 0 ? (
        <div ref={list} id={`${id}-list`} role="listbox" aria-label={label} aria-multiselectable={multiple || undefined} className="flex max-h-popover-list-height flex-col overflow-y-auto">
          {shown.map((g, i) =>
            g.label ? (
              <div key={g.label} role="group" aria-label={g.label} className="flex flex-col">
                <span aria-hidden="true" className="px-150 pt-100 pb-50 text-xs text-text-muted">
                  {g.label}
                </span>
                {g.choices.map((c) => row(c.key, c.content, c.checked))}
              </div>
            ) : (
              <div key={i} role="presentation" className="flex flex-col">
                {g.choices.map((c) => row(c.key, c.content, c.checked))}
              </div>
            ),
          )}
          {offered && row(CREATE, <span className="truncate">{offered.label(typed.trim())}</span>)}
        </div>
      ) : (
        <p role="status" className="px-150 py-100 text-sm text-text-muted">
          {empty}
        </p>
      )}
      {left > 0 && <p className="px-150 text-xs text-text-muted">{more(left)}</p>}
      {clear && (
        <div className="flex border-t-(length:--border-width-hairline) border-border-default pt-100">
          <Button emphasis="low" size={finger ? 'finger' : 'sm'} onClick={clear.onClear}>
            {clear.label}
          </Button>
        </div>
      )}
    </div>
  );
}

// ---- Lists ----

const Glyph = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-button-icon-size-sm">
    <path d={d} />
  </svg>
);
const UP = <Glyph d="M12 19V5M6 11l6-6 6 6" />;
const DOWN = <Glyph d="M12 5v14M6 13l6 6 6-6" />;
const BACK = <Glyph d="M15 6l-6 6 6 6" />;
const REMOVE = <Glyph d="M6 6l12 12M18 6L6 18" />;

/** Up, down and away, for one entry of a list. Focus follows the entry: a
 *  second press on Move up moves the same one again. */
function EntryButtons({ index, count, name, labels, finger, onMove, onRemove }: { index: number; count: number; name: string; labels: ListLabels; finger: boolean; onMove: (to: number) => void; onRemove: () => void }) {
  const size = finger ? 'finger' : 'xs';
  return (
    <span className="ml-auto flex shrink-0">
      <Button emphasis="low" size={size} icon={UP} label={labels.moveUp(name)} disabled={index === 0} focusableWhenDisabled onClick={() => onMove(index - 1)} />
      <Button emphasis="low" size={size} icon={DOWN} label={labels.moveDown(name)} disabled={index === count - 1} focusableWhenDisabled onClick={() => onMove(index + 1)} />
      <Button emphasis="low" size={size} icon={REMOVE} label={labels.remove(name)} onClick={onRemove} />
    </span>
  );
}

type ListLabels = { moveUp: (name: string) => string; moveDown: (name: string) => string; remove: (name: string) => string };

export type ChecklistEntry = { id: string; text: string; done: boolean };
export type ChecklistEditorProps = {
  items: ChecklistEntry[];
  labels: ListLabels & { item: string; add: string; progress: string };
  finger?: boolean;
  onTick: (id: string, done: boolean) => void;
  onRename: (id: string, text: string) => void;
  onMove: (id: string, to: number) => void;
  onRemove: (id: string) => void;
  onAdd: (text: string) => void;
};

export function ChecklistEditor({ items, labels, finger = false, onTick, onRename, onMove, onRemove, onAdd }: ChecklistEditorProps) {
  const add = useRef<HTMLDivElement>(null);
  const done = items.filter((i) => i.done).length;
  return (
    <div className="flex min-h-0 flex-col gap-100 p-100">
      {items.length > 0 && (
        <span role="status" className="flex">
          <Meter shape="bar" share={done / items.length} text={labels.progress} title={labels.progress} />
        </span>
      )}
      {items.length > 0 && (
        <ul className="m-0 flex max-h-popover-list-height list-none flex-col gap-50 overflow-y-auto p-0">
          {items.map((item, i) => (
            <li key={item.id} className="flex items-center gap-100">
              <Checkbox size={finger ? 'finger' : 'md'} checked={item.done} label={item.text} onCheckedChange={(on) => onTick(item.id, on)} />
              <SavedField label={labels.item} value={item.text} finger={finger} onSave={(text) => (text ? onRename(item.id, text) : onRemove(item.id))} onEnter={() => add.current?.querySelector('input')?.focus()} />
              <EntryButtons
                index={i}
                count={items.length}
                name={item.text}
                labels={labels}
                finger={finger}
                onMove={(to) => onMove(item.id, to)}
                onRemove={() => {
                  onRemove(item.id);
                  // The button pressed goes with its line.
                  add.current?.querySelector('input')?.focus();
                }}
              />
            </li>
          ))}
        </ul>
      )}
      <div ref={add}>
        <SavedField adds label={labels.add} hint={labels.add} value="" finger={finger} onSave={(text) => text && onAdd(text)} />
      </div>
    </div>
  );
}

export type SavedFieldProps = {
  label: string;
  /** Text, unless it says a date ("2026-12-24"). */
  kind?: 'text' | 'date';
  hint?: string;
  value: string;
  finger?: boolean;
  /** Empties after a save, for the next one: a list's add field. */
  adds?: boolean;
  /** Takes the focus when its panel opens, its text selected. */
  first?: boolean;
  onSave: (text: string) => void;
  onEnter?: () => void;
  /** Why this text cannot be saved, already translated: said under the field,
   *  which keeps it. Escape gives the old text back. */
  refuse?: (text: string) => string | undefined;
};

/** A date field takes years of six digits, and nothing here reads them. */
const LAST_DAY = '9999-12-31';

/** One line in a panel. Saved on Enter, on leaving it and when the panel
 *  closes; Escape gives the old text back first, and closes the panel next. */
export function SavedField({ label, kind = 'text', hint, value, finger = false, adds, first, onSave, onEnter, refuse }: SavedFieldProps) {
  const id = useId();
  const [text, setText] = useState(value);
  const now = useRef({ text, value, onSave });
  now.current = { ...now.current, value, onSave };
  // Set by hand as well as drawn: Enter and the leaving that follows it are
  // one save, though nothing was drawn in between.
  const type = (next: string) => {
    now.current.text = next;
    setText(next);
  };
  const [refused, setRefused] = useState<string>();
  const input = useRef<HTMLInputElement>(null);
  const save = (): boolean => {
    // A date emptied part by part reads as empty from the first part on, and
    // says nothing more when the last one goes: the field itself is asked.
    if (kind === 'date' && input.current && !input.current.validity.badInput) now.current.text = input.current.value;
    const { text, value, onSave } = now.current;
    if (text.trim() === value) return true;
    const why = refuse?.(text.trim());
    setRefused(why);
    if (why) return false;
    // The add field empties for the next one; a renamed line keeps its text.
    if (adds) type('');
    else now.current.value = text.trim();
    onSave(text.trim());
    return true;
  };
  // Renamed elsewhere while nobody was typing here.
  const last = useRef(value);
  useEffect(() => {
    if (now.current.text === last.current) type(value);
    last.current = value;
  }, [value]);
  const leave = useRef(save);
  leave.current = save;
  useEffect(() => () => void leave.current(), []);
  const field = (
    <input
      ref={input}
      type={kind}
      max={kind === 'date' ? LAST_DAY : undefined}
      aria-label={label}
      aria-invalid={refused ? true : undefined}
      aria-describedby={refused ? id : undefined}
      placeholder={hint}
      autoComplete="off"
      data-first={first ? '' : undefined}
      value={text}
      className={lineLook({ finger, kind: adds ? 'line' : 'setting', align: 'start' })}
      onFocus={(e) => first && e.target.select()}
      onChange={(e) => {
        setRefused(undefined);
        // Half a date reads as empty: not a wish to clear it.
        if (e.target.validity.badInput) setText(e.target.value);
        else type(e.target.value);
      }}
      onBlur={() => save()}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Enter') {
          e.preventDefault();
          if (save()) onEnter?.();
        } else if (e.key === 'Escape' && text !== value) {
          e.preventDefault();
          e.stopPropagation();
          setRefused(undefined);
          type(value);
        }
      }}
    />
  );
  return (
    <div className="flex w-full min-w-0 flex-col gap-50">
      {field}
      {refused && (
        <p id={id} role="alert" className="m-0 text-xs text-danger">
          {refused}
        </p>
      )}
    </div>
  );
}

export type Upload = { key: string; name: string; /** 0 to 1, while it is sent. */ share: number; /** Why it did not arrive. */ error?: string };
export type FilesEditorProps = {
  label: string;
  files: { url: string; name: string; image: boolean }[];
  uploads: readonly Upload[];
  labels: ListLabels & { add: string; uploading: (name: string) => string; dismiss: (name: string) => string };
  finger?: boolean;
  /** Names alone, nothing to open (FileChips). */
  closed?: boolean;
  onAdd: (files: File[]) => void;
  onMove: (from: number, to: number) => void;
  onRemove: (index: number) => void;
  onDismiss: (key: string) => void;
};

/** The files of a value, each opening in a new tab, and files being sent.
 *  Files may be dropped anywhere on it. */
export function FilesEditor({ label, files, uploads, labels, finger = false, closed, onAdd, onMove, onRemove, onDismiss }: FilesEditorProps) {
  const input = useRef<HTMLInputElement>(null);
  const add = useRef<HTMLButtonElement>(null);
  return (
    <div
      className="flex min-h-0 flex-col gap-100 p-100"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault();
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        onAdd([...e.dataTransfer.files]);
      }}
    >
      {files.length > 0 && (
        <ul aria-label={label} className="m-0 flex max-h-popover-list-height list-none flex-col gap-50 overflow-y-auto p-0">
          {files.map((f, i) => (
            <li key={f.url} className="flex min-w-0 items-center gap-100">
              <FileChips label={f.name} files={[f]} size={finger ? 'finger' : 'xs'} closed={closed} />
              <EntryButtons
                index={i}
                count={files.length}
                name={f.name}
                labels={labels}
                finger={finger}
                onMove={(to) => onMove(i, to)}
                onRemove={() => {
                  onRemove(i);
                  add.current?.focus();
                }}
              />
            </li>
          ))}
        </ul>
      )}
      {uploads.map((u) => (
        <div key={u.key} className="flex min-w-0 items-center gap-100 px-100 text-sm">
          {u.error ? (
            <>
              <span role="alert" className="min-w-0 break-words text-danger">
                {u.name}: {u.error}
              </span>
              <span className="ml-auto flex shrink-0">
                <Button emphasis="low" size={finger ? 'finger' : 'xs'} icon={REMOVE} label={labels.dismiss(u.name)} onClick={() => onDismiss(u.key)} />
              </span>
            </>
          ) : (
            <>
              <span className="min-w-0 truncate text-text-muted">{u.name}</span>
              <span role="progressbar" aria-label={labels.uploading(u.name)} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(u.share * 100)} className="ml-auto flex shrink-0">
                <Meter shape="bar" share={u.share} text={`${Math.round(u.share * 100)}%`} title={labels.uploading(u.name)} />
              </span>
            </>
          )}
        </div>
      ))}
      <input
        ref={input}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          const chosen = [...(e.target.files ?? [])];
          // The same file can be chosen again after it was removed.
          e.target.value = '';
          if (chosen.length) onAdd(chosen);
        }}
      />
      <span className="flex">
        <Button ref={add} emphasis="medium" size={finger ? 'finger' : 'sm'} onClick={() => input.current?.click()}>
          {labels.add}
        </Button>
      </span>
    </div>
  );
}
