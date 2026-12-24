import { useContext, useEffect, useRef, type ReactNode } from 'react';
import { Dialog } from '@base-ui/react/dialog';
import { cva } from 'class-variance-authority';
import { PeekEscape } from './peekEscape';
import { Button } from './Button';

// A panel beside the page (spec 033 slice 6, mockup C1): the comments. On a
// wide screen it stands at the right, under the page header, and the page
// makes room for it (the caller pads the page by comments-panel.width); it
// takes no focus of its own and closes only by its button, so the page stays
// in use beside it. On a phone (`sheet`) it is a sheet from the bottom over
// the page, from Base UI's dialog: focus goes into it, Escape or a press on
// the page closes it, and focus goes back.
//
// Inside a row opened beside or over its database (ui/Peek) it stands in that
// panel, not at the window's edge: at its right where the panel has room
// (`beside`), over its page where it has not (`over`; the Peek hands it the Escape).
//
// Head: a title and a close button; then the body, which scrolls; then a
// foot that stays (the box for a new comment). Owns its look: no className
// or style from where it is used.

export type SidePanelProps = {
  open: boolean;
  /** The panel's name, already translated: the heading and what is read out. */
  title: string;
  /** Beside the title, muted: a count. */
  count?: string;
  /** The close button's name, already translated. */
  closeLabel: string;
  onClose: () => void;
  /** On a phone: a sheet from the bottom instead of a panel at the side. */
  sheet: boolean;
  /** Within a ui/Peek; without it, beside the page. */
  within?: 'beside' | 'over';
  /** Under the head, before the body: a filter. */
  bar?: ReactNode;
  foot?: ReactNode;
  children: ReactNode;
};

const X = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="size-button-icon-size-sm">
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);

const place = cva('right-0 bottom-0 top-comments-panel-top z-(--layer-sticky) flex flex-col border-border-default bg-surface-default text-text-default', {
  variants: {
    within: {
      page: 'fixed w-comments-panel-width border-l-(length:--border-width-hairline)',
      beside: 'absolute w-comments-panel-width border-l-(length:--border-width-hairline)',
      over: 'absolute left-0',
    },
  },
});

function Inside({ title, count, closeLabel, onClose, bar, foot, children, heading }: Omit<SidePanelProps, 'open' | 'sheet' | 'within'> & { heading: ReactNode }) {
  return (
    <>
      <div className="flex shrink-0 items-center gap-100 px-300 pt-200 pb-100">
        {heading}
        {count && <span className="text-sm text-text-muted">{count}</span>}
        <span className="ml-auto" />
        <Button emphasis="low" size="sm" icon={X} label={closeLabel} onClick={onClose} />
      </div>
      {bar && <div className="px-300 pb-100">{bar}</div>}
      <div className="min-h-0 overflow-y-auto px-200 pb-200">{children}</div>
      {foot && <div className="mt-auto shrink-0 border-t-(length:--border-width-hairline) border-border-default px-300 py-200">{foot}</div>}
    </>
  );
}

export function SidePanel(props: SidePanelProps) {
  const { open, sheet, within, title, onClose } = props;
  const escape = useContext(PeekEscape);
  const over = open && !sheet && within === 'over';
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!over || !escape) return;
    escape.current = () => close.current();
    return () => void (escape.current = null);
  }, [over, escape]);
  const headingClass = 'm-0 text-md font-button text-text-default';
  if (sheet) {
    return (
      <Dialog.Root
        open={open}
        onOpenChange={(next) => {
          if (!next) onClose();
        }}
      >
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-(--dialog-layer) bg-dialog-backdrop" />
          <Dialog.Popup className="fixed inset-x-0 bottom-0 top-comments-panel-sheet-gap z-(--dialog-layer) flex flex-col rounded-t-lg bg-surface-raised text-text-default shadow-overlay">
            <Inside {...props} heading={<Dialog.Title className={headingClass}>{title}</Dialog.Title>} />
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    );
  }
  if (!open) return null;
  return (
    <aside
      aria-label={title}
      className={place({ within: within ?? 'page' })}
    >
      <Inside {...props} heading={<h2 className={headingClass}>{title}</h2>} />
    </aside>
  );
}
