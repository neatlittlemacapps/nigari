import { useRef, useState } from 'react';

// A menu opened from something in a table, and where the focus goes when it
// closes (spec 035): back to what it was opened from, unless a press put it
// somewhere else, or an item said what comes next (`then`).

export type MenuState<T> = {
  /** What it was opened for; kept while it closes, for its title. */
  for: T | null;
  show: (what: T, at: HTMLElement) => void;
  /** Closes it; `then` runs once it is gone: until then it holds the focus. It
   *  is given what the menu was opened from. */
  close: (then?: (at: HTMLElement) => void) => void;
  /** Spread over ui/Menu. */
  menu: { open: boolean; anchor: () => DOMRect | null; onClose: (by: 'escape' | 'outside' | 'other') => void; onClosed: () => void };
};

export function useMenu<T>(): MenuState<T> {
  const [target, setTarget] = useState<{ what: T; at: HTMLElement } | null>(null);
  const [open, setOpen] = useState(false);
  const after = useRef<(() => void) | null>(null);
  const back = () => target?.at.focus();
  return {
    for: target?.what ?? null,
    show: (what, at) => {
      setTarget({ what, at });
      setOpen(true);
    },
    close: (then) => {
      after.current = then && target ? () => then(target.at) : back;
      setOpen(false);
    },
    menu: {
      open,
      anchor: () => target?.at.getBoundingClientRect() ?? null,
      onClose: (by) => {
        setOpen(false);
        if (by !== 'outside') after.current ??= back;
      },
      onClosed: () => {
        after.current?.();
        after.current = null;
      },
    },
  };
}
