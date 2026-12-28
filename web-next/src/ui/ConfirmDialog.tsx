import { useRef } from 'react';
import { AlertDialog } from '@base-ui/react/alert-dialog';
import { Button } from './Button';

// A question asked before something that cannot be taken back (spec 034,
// slice 3: the trash's Delete forever). Base UI's alert dialog: it takes
// focus, Escape answers Cancel, a press beside it does nothing (an answer
// has to be given), and focus goes back to where it was opened from.
//
// Cancel has the focus when it opens: Enter alone must not destroy anything.
// The confirming button says what it does ("Delete forever"), never "OK".
//
// Above every panel and menu: it can be asked from within one.
//
// Owns its look: no className or style from where it is used.

export type ConfirmDialogProps = {
  open: boolean;
  /** The question, already translated: "Delete “Notes” forever?". */
  title: string;
  /** What follows from it, already translated. */
  body?: string;
  /** The confirming button's label, already translated. */
  confirmLabel: string;
  cancelLabel: string;
  /** The confirming button is red: it destroys something. */
  destructive?: boolean;
  /** On a phone: buttons a finger can hit. */
  touch?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  /** Where the focus goes once it is answered, where the answer draws anew what
   *  had it: null for that itself, as without this. */
  returnTo?: () => HTMLElement | null;
};

export function ConfirmDialog({ open, title, body, confirmLabel, cancelLabel, destructive, touch, onConfirm, onCancel, returnTo }: ConfirmDialogProps) {
  const cancel = useRef<HTMLButtonElement>(null);
  return (
    <AlertDialog.Root open={open} onOpenChange={(next) => !next && onCancel()}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="fixed inset-0 z-(--layer-modal) bg-dialog-backdrop" />
        <AlertDialog.Popup
          initialFocus={cancel}
          finalFocus={returnTo}
          className="fixed inset-x-0 top-600 z-(--layer-modal) mx-auto flex w-dialog-width-md max-w-full flex-col gap-300 rounded-lg bg-surface-raised p-300 text-text-default shadow-overlay outline-none"
        >
          <AlertDialog.Title className="m-0 text-md font-button text-text-default">{title}</AlertDialog.Title>
          {body && <AlertDialog.Description className="m-0 text-sm text-text-muted">{body}</AlertDialog.Description>}
          <div className="flex justify-end gap-150">
            <Button ref={cancel} emphasis="medium" size={touch ? 'finger' : 'md'} onClick={onCancel}>
              {cancelLabel}
            </Button>
            <Button emphasis="high" tone={destructive ? 'destructive' : 'primary'} size={touch ? 'finger' : 'md'} onClick={onConfirm}>
              {confirmLabel}
            </Button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
