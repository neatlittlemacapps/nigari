import { useState, type ReactNode } from 'react';
import { Popover } from '@base-ui/react/popover';

// A quiet chip that opens a panel under it (spec 033, T050; mockup D3): the
// filter of a database embed, "Status is Next". The chip says what is set;
// the panel changes it. Unlike Floating it takes focus, as any popover does:
// the person works in the panel, then Escape or a press outside closes it
// and focus goes back to the chip (Base UI). Owns its look: no className or
// style from where it is used.

export type ChipPopoverProps = {
  /** Before the text: a small glyph. */
  icon: ReactNode;
  /** What the chip shows, already translated. */
  text: string;
  /** The panel's name, already translated (read out). */
  panelLabel: string;
  children: ReactNode;
};

export function ChipPopover({ icon, text, panelLabel, children }: ChipPopoverProps) {
  const [open, setOpen] = useState(false);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        className={[
          'inline-flex h-button-height-sm max-w-full items-center gap-100 rounded-button bg-hover px-button-padding-x-sm cursor-pointer',
          'text-sm text-text-default hover:bg-active data-popup-open:bg-active',
          'focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus',
        ].join(' ')}
      >
        <span aria-hidden="true" className="flex shrink-0 text-text-muted">
          {icon}
        </span>
        <span className="truncate">{text}</span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="end" sideOffset={4} collisionPadding={8} className="z-(--popover-layer)">
          <Popover.Popup
            aria-label={panelLabel}
            className="flex max-h-popover-list-height w-popover-width flex-col gap-150 overflow-y-auto rounded-lg bg-surface-raised p-150 text-text-default shadow-overlay"
          >
            {children}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
