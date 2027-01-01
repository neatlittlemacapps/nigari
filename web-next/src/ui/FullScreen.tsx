import { useEffect, useRef, type ReactNode } from 'react';
import { Dialog } from '@base-ui/react/dialog';
import { Button } from './Button';

// A screen of its own over the app (spec 037, T018; mockup frames 4 to 6):
// the whole window, a head with its name and the way out, and under it what
// there is to choose from (`aside`) beside what was chosen (`children`), with
// its own bar above it. On a phone the caller gives one of the two at a time,
// and `back` leads to the other.
//
// From Base UI's dialog: the focus stays in it, Escape leaves it, and what it
// was opened from has the focus again (`returnTo`, as a menu that is gone by
// then opened it). Above a row opened beside or over its table, which waits
// under it, and below a question asked from it (ConfirmDialog).
//
// Not Peek's `full`: a Peek in a Peek would leave both on one Escape.
//
// Owns its look: no className or style from where it is used.

const Sign = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-button-icon-size-md">
    <path d={d} />
  </svg>
);
const CLOSE = <Sign d="M18 6 6 18M6 6l12 12" />;
const BACK = <Sign d="M15 18l-6-6 6-6" />;

export type FullScreenProps = {
  /** What it is: "Version history". Already translated, as every word here. */
  title: string;
  /** Of what, quieter beside it: the page's title. */
  note?: string;
  closeLabel: string;
  onClose: () => void;
  /** One step back, in place of closing, on a phone. */
  back?: { label: string; onBack: () => void };
  /** Where the focus goes when it closes. */
  returnTo: () => HTMLElement | null | undefined;
  /** What to choose from, at the left; the whole width without `children`. */
  aside?: ReactNode;
  asideLabel?: string;
  /** Under the list, and not scrolled with it. */
  asideFoot?: ReactNode;
  /** Over what was chosen, and not scrolled with it. */
  bar?: ReactNode;
  /** Under it, on a phone: the one main action. */
  foot?: ReactNode;
  /** The name of what was chosen, read out. */
  bodyLabel?: string;
  /** What is shown: another one starts at its top. */
  shows?: string;
  touch?: boolean;
  children?: ReactNode;
};

export function FullScreen({ title, note, closeLabel, onClose, back, returnTo, aside, asideLabel, asideFoot, bar, foot, bodyLabel, shows, touch, children }: FullScreenProps) {
  const popup = useRef<HTMLDivElement>(null);
  const now = useRef(returnTo);
  now.current = returnTo;
  useEffect(
    () => () =>
      // Once it has left the page; the focus is lost with it unless something
      // took it meanwhile.
      void requestAnimationFrame(() => {
        const at = document.activeElement;
        if (!at || at === document.body) now.current()?.focus({ preventScroll: true });
      }),
    [],
  );
  const size = touch ? 'finger' : 'md';
  return (
    <Dialog.Root open onOpenChange={(next) => !next && (back ? back.onBack() : onClose())}>
      <Dialog.Portal>
        <Dialog.Popup ref={popup} initialFocus={popup} className="fixed inset-0 z-(--dialog-layer) flex flex-col bg-surface-default text-text-default outline-none">
          <header className="flex h-comments-panel-top shrink-0 items-center gap-100 border-b-(length:--border-width-hairline) border-border-default px-200">
            {back && <Button emphasis="low" size={size} icon={BACK} label={back.label} onClick={back.onBack} />}
            <span className="mr-auto flex min-w-0 items-baseline gap-150">
              <Dialog.Title className="m-0 shrink-0 text-md font-button text-text-default">{title}</Dialog.Title>
              {note && <span className="truncate text-sm text-text-muted">{note}</span>}
            </span>
            <Button emphasis="low" size={size} icon={CLOSE} label={closeLabel} onClick={onClose} />
          </header>
          <div className="flex min-h-0 flex-auto">
            {aside && (
              <nav aria-label={asideLabel} data-alone={!children || undefined} className="flex w-popover-width shrink-0 flex-col border-r-(length:--border-width-hairline) border-border-default bg-surface-sidebar data-alone:w-full data-alone:border-transparent data-alone:bg-surface-default">
                <div className="min-h-0 flex-auto overflow-y-auto overscroll-contain p-100">{aside}</div>
                {asideFoot && <p className="m-0 shrink-0 border-t-(length:--border-width-hairline) border-border-default px-200 py-150 text-xs text-text-muted">{asideFoot}</p>}
              </nav>
            )}
            {children && (
              <section aria-label={bodyLabel} className="flex w-0 flex-auto flex-col">
                {bar && <div className="flex min-h-comments-panel-top shrink-0 items-center gap-100 border-b-(length:--border-width-hairline) border-border-default px-200">{bar}</div>}
                {/* Reached by Tab, so the arrow keys scroll it. The ring is a
                    border: around it there is the window's edge. */}
                <div key={shows} role="group" aria-label={bodyLabel} tabIndex={0} className="min-h-0 flex-auto overflow-y-auto overscroll-contain border-(length:--focus-width) border-transparent outline-none focus-visible:border-focus">
                  <div className="mx-auto flex max-w-page-width flex-col gap-300 px-400 py-400">{children}</div>
                </div>
                {foot && <div className="flex shrink-0 flex-col border-t-(length:--border-width-hairline) border-border-default p-200">{foot}</div>}
              </section>
            )}
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
