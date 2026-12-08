import type { ReactNode } from 'react';
import { Popover } from '@base-ui/react/popover';

// A raised panel held to a point on the screen (spec 033, T037), from Base
// UI's popover: the editor's text toolbar over a selection and its slash
// menu under the caret. Unlike a popover, it never takes focus, on opening
// or closing: the person keeps typing in the editor, which drives it
// (initialFocus and finalFocus false). Base UI places it, keeps it on the
// screen and closes it on Escape or a press outside (onDismiss).
//
// Owns its look: no className or style from where it is used.

export type FloatingProps = {
  open: boolean;
  /** Where it hangs: the selection's or the caret's rectangle, read when it is
   *  placed and again on scroll. null hides it. */
  anchor: () => DOMRect | null;
  /** below for a menu under the caret, above for a toolbar over a selection. */
  side: 'top' | 'bottom';
  /** Closed by Escape or by a press outside. After Escape the caller puts
   *  focus back where it was (focus never moves on its own here). */
  onDismiss: (by: 'escape' | 'outside') => void;
  children: ReactNode;
};

export function Floating({ open, anchor, side, onDismiss, children }: FloatingProps) {
  // A virtual element: Base UI asks it for its rectangle when it places the
  // panel. An empty rectangle while nothing is selected keeps it off screen.
  const virtual = {
    getBoundingClientRect: () => anchor() ?? new DOMRect(-9999, -9999, 0, 0),
  };
  return (
    <Popover.Root
      open={open}
      modal={false}
      onOpenChange={(next, details) => {
        if (!next) onDismiss(details.reason === 'escape-key' ? 'escape' : 'outside');
      }}
    >
      <Popover.Portal>
        <Popover.Positioner anchor={virtual} side={side} align="start" sideOffset={8} collisionPadding={8} className="z-(--popover-layer)">
          <Popover.Popup
            initialFocus={false}
            finalFocus={false}
            className="rounded-lg bg-surface-raised text-text-default shadow-overlay"
          >
            {children}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
