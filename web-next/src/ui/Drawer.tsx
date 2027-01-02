import type { ReactNode } from 'react';
import { Dialog } from '@base-ui/react/dialog';

// The phone's sidebar (spec 034, T004; mockup C5): a panel from the left over
// the page, from Base UI's dialog. Focus goes into it, Escape or a press on
// the page beside it closes it, and focus goes back to the button that
// opened it (Base UI's own return). As wide as a popover (popover.width,
// 320 px) and never wider than the screen, so a strip of the page stays in
// view to press.
//
// It draws no head of its own: the caller fills it (the workspace switcher,
// search, the tree, the user menu), as the sidebar on a wide screen is.
// Owns its look: no className or style from where it is used.

export type DrawerProps = {
  open: boolean;
  onClose: () => void;
  /** Its accessible name, already translated ("Pages"). */
  label: string;
  children: ReactNode;
};

export function Drawer({ open, onClose, label, children }: DrawerProps) {
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-(--dialog-layer) bg-dialog-backdrop" />
        <Dialog.Popup
          aria-label={label}
          data-drawer=""
          className="fixed inset-y-0 left-0 z-(--dialog-layer) flex w-popover-width max-w-full flex-col overflow-y-auto bg-surface-default text-text-default shadow-overlay outline-none"
        >
          {children}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
