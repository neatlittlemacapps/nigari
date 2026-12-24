import { useEffect, useRef, type ReactNode } from 'react';
import { cva } from 'class-variance-authority';
import { FOCUSABLE, trapStep } from '../../../web/src/modalKeys';
import { PeekEscape } from './peekEscape';

// A database's row opened without leaving the database (spec 035, T023;
// mockup frame 3), in one of three forms:
//
// - `side`: a panel at the right, and the table beside it stays in use;
// - `center`: over the middle of the screen, the table dimmed behind it;
// - `full`: the whole screen, where there is no room for either (a phone).
//
// Focus goes in when it opens and when it shows another row (`shows`), and
// back to `returnTo` when it closes. Escape closes it, a press on the dimmed
// table too. Escape is taken only when nothing else wants it: not while a
// menu, a dialog or a value's editor is open over it, and in a text the first
// Escape leaves the text and the second closes, so typing is never one stray
// key away from losing the panel. Comments that cover the page (SidePanel's
// `over`) close before the row does. `center` and `full` keep Tab inside.
//
// Not Base UI's dialog: that closes on a press in anything drawn elsewhere on
// the page, and the page inside has such parts (the text toolbar, the blocks'
// menus). Not SidePanel either, which takes no focus (plan R2).
//
// The panel is one flex column that does not scroll: the caller puts in a bar
// that stays and a body that scrolls. No transform or filter on it, or the
// phone's keyboard bar would hang from it, not from the screen.
//
// Owns its look: no className or style from where it is used.

export type PeekProps = {
  form: 'side' | 'center' | 'full';
  /** Its name, read out: "Page preview". Already translated. */
  label: string;
  /** Which row it shows. */
  shows: string;
  onClose: () => void;
  /** Where focus goes when it closes: the row it showed. */
  returnTo: () => HTMLElement | null | undefined;
  children: ReactNode;
};

// One element for all forms: a window made narrow changes the look and must
// not draw the page inside anew, with its open connection and its caret.
const around = cva('', {
  variants: {
    form: {
      side: 'contents',
      center: 'fixed inset-0 z-(--center-panel-layer) flex items-stretch justify-center bg-dialog-backdrop p-400',
      full: 'contents',
    },
  },
});
// As wide beside the table as a dialog: web/'s 38% of the window is a number
// no token holds, and at 1280 px the mockup's 500 is within 20 px of it.
const panel = cva('flex flex-col overflow-hidden bg-surface-default text-text-default outline-none', {
  variants: {
    form: {
      side: 'fixed inset-y-0 right-0 z-(--side-panel-layer) w-dialog-width-md border-l-(length:--border-width-hairline) border-border-default shadow-overlay',
      center: 'relative w-center-panel-width max-w-full rounded-dialog shadow-overlay',
      full: 'fixed inset-0 z-(--side-panel-layer)',
    },
  },
});

const OVER = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]';
/** Something is open over the panel: a menu, a dialog, a value's editor. All
 *  of them are drawn at the end of the body, outside the app's own element; a
 *  list that is part of a page is not over anything. */
const covered = (self: Element) => {
  const app = self.closest('body > *');
  return [...document.querySelectorAll(OVER)].some((el) => !app?.contains(el) && el.getClientRects().length > 0);
};

const NOT_TEXT = ['checkbox', 'radio', 'button', 'submit', 'file'];
const isText = (el: Element | null): el is HTMLElement =>
  el instanceof HTMLElement && (el.isContentEditable || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (el instanceof HTMLInputElement && !NOT_TEXT.includes(el.type)));

export function Peek({ form, label, shows, onClose, returnTo, children }: PeekProps) {
  const ref = useRef<HTMLDivElement>(null);
  const modal = form !== 'side';
  const inside = useRef<(() => void) | null>(null);
  const now = useRef({ onClose, returnTo, modal });
  now.current = { onClose, returnTo, modal };

  useEffect(() => {
    const el = ref.current;
    if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true });
    // The row before it may have held the focus and is gone.
  }, [shows]);
  useEffect(
    () => () => {
      // Gone from the page by now, and the focus with it, if it was inside.
      const at = document.activeElement;
      if (!at || at === document.body) now.current.returnTo()?.focus({ preventScroll: true });
    },
    [],
  );

  // How things stood when the key or the press began. By the time it arrives
  // here a menu has closed on it, and nothing would say whose it was.
  const before = useRef({ covered: false, text: null as HTMLElement | null, selected: false });
  useEffect(() => {
    const look = () => {
      const at = document.activeElement;
      const text = isText(at) ? at : null;
      before.current = { covered: !!ref.current && covered(ref.current), text, selected: !!text?.isContentEditable && !document.getSelection()?.isCollapsed };
    };
    const onKey = (e: KeyboardEvent) => {
      const el = ref.current;
      const { covered: over, text, selected } = before.current;
      if (!el || e.defaultPrevented || e.isComposing || over) return;
      if (e.key === 'Escape') {
        // A text outside the panel, and a selection whose toolbar this
        // Escape closes, keep their Escape.
        if (text && (!el.contains(text) || selected)) return;
        e.preventDefault();
        if (text) el.focus({ preventScroll: true });
        else (inside.current ?? now.current.onClose)();
        return;
      }
      if (!now.current.modal || e.key !== 'Tab' || e.altKey || e.ctrlKey || e.metaKey) return;
      const at = document.activeElement;
      const all = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.getClientRects().length > 0 && getComputedStyle(x).visibility !== 'hidden');
      const index = at instanceof HTMLElement ? all.indexOf(at) : -1;
      // Inside, on something the list does not hold: the browser goes on.
      if (index < 0 && at !== el && el.contains(at)) return;
      const next = trapStep(index, all.length, e.shiftKey);
      if (next === null) return;
      e.preventDefault();
      all[next].focus();
    };
    window.addEventListener('keydown', look, true);
    window.addEventListener('pointerdown', look, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', look, true);
      window.removeEventListener('pointerdown', look, true);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  return (
    <div
      className={around({ form })}
      onMouseDown={(e) => {
        if (form !== 'center' || e.target !== e.currentTarget || e.button !== 0) return;
        // The press would take the focus from where closing puts it.
        e.preventDefault();
        if (!before.current.covered) onClose();
      }}
    >
      <div ref={ref} role={modal ? 'dialog' : 'complementary'} aria-modal={modal || undefined} aria-label={label} data-peek="" tabIndex={-1} className={panel({ form })}>
        <PeekEscape.Provider value={inside}>{children}</PeekEscape.Provider>
      </div>
    </div>
  );
}
