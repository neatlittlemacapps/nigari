import { useRef, useState, type ReactNode } from 'react';
import { cva } from 'class-variance-authority';
import { EditorPanel } from './ValueEditor';

// A chip that opens a panel under it (spec 033, T050; mockup D3; spec 035,
// T027): a filter or the sort of a database, "Status is Next". The chip says
// what is set; the panel changes it, and is a sheet on a phone. The person
// works in the panel, then Escape or a press outside closes it and focus goes
// back to the chip. Owns its look: no className or style from where it is
// used.

export type ChipPopoverProps = {
  /** set: it does something. unset: a filter still without a value. */
  look?: 'set' | 'unset';
  /** Before the text: a small glyph. */
  icon?: ReactNode;
  /** What it is about, drawn stronger: the property's name. */
  name?: string;
  /** What the chip says, already translated. */
  text?: string;
  /** The panel's name, already translated: read out, and a sheet's title. */
  panelLabel: string;
  /** On a phone: a 44px chip and a sheet, closed by `doneLabel`. */
  sheet?: boolean;
  doneLabel?: string;
  /** Held by the caller; left out, the chip opens and closes itself. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
};

const chip = cva(
  [
    'inline-flex max-w-full shrink-0 items-center gap-100 rounded-full border-(length:--border-width-hairline) cursor-pointer whitespace-nowrap',
    'focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus',
  ],
  {
    variants: {
      look: {
        set: 'border-transparent bg-primary-subtle text-primary-hover aria-expanded:border-primary',
        unset: 'border-border-default bg-transparent text-text-muted hover:bg-hover aria-expanded:bg-hover',
      },
      sheet: { true: 'h-button-height-finger px-button-padding-x-finger text-md', false: 'h-button-height-sm px-button-padding-x-sm text-sm' },
    },
  },
);

export function ChipPopover({ look = 'set', icon, name, text, panelLabel, sheet = false, doneLabel = '', open: held, onOpenChange, children }: ChipPopoverProps) {
  const [own, setOwn] = useState(false);
  const open = held ?? own;
  const button = useRef<HTMLButtonElement>(null);
  const show = (next: boolean) => {
    setOwn(next);
    onOpenChange?.(next);
  };
  // The press that closes an open panel (it is outside it) must not open it
  // again when it ends on the chip.
  const wasOpen = useRef(false);
  return (
    <>
      <button
        ref={button}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        className={chip({ look, sheet })}
        onPointerDown={() => (wasOpen.current = open)}
        onClick={(e) => {
          show(!(e.detail > 0 ? wasOpen.current : open));
          wasOpen.current = false;
        }}
      >
        {icon && (
          <span aria-hidden="true" className="flex shrink-0">
            {icon}
          </span>
        )}
        <span className="truncate">
          {name && <span className="font-button">{name}</span>}
          {name && text && ' '}
          {text}
        </span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-button-icon-size-sm shrink-0">
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      <EditorPanel open={open} onClose={() => show(false)} from={button} sheet={sheet} label={panelLabel} doneLabel={doneLabel}>
        <div className="flex min-h-0 flex-col gap-100 p-50">{children}</div>
      </EditorPanel>
    </>
  );
}
