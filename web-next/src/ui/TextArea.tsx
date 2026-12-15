import { forwardRef, type ComponentPropsWithoutRef } from 'react';

// A box for a few lines of text (spec 033 slice 6): a comment, a reply to
// one. It grows with what is written (field-sizing), from two lines up to a
// popover list's height, then scrolls. Field's look: the same edge, the edge
// in the accent when focused, no ring (a browser counts a text box as
// keyboard-focused however it was reached).
//
// The label is read out, not shown: a comment box sits under what it is
// about, which already says it (the mockup's C4). Owns its look: no
// className or style from where it is used.

export type TextAreaProps = Omit<ComponentPropsWithoutRef<'textarea'>, 'className' | 'style' | 'children' | 'rows'> & {
  /** Read out for the box, already translated. */
  label: string;
};

export const TextArea = forwardRef<HTMLTextAreaElement, TextAreaProps>(function TextArea({ label, ...box }, ref) {
  return (
    <textarea
      ref={ref}
      {...box}
      aria-label={label}
      rows={2}
      className={[
        'block w-full resize-none field-sizing-content max-h-popover-list-height px-input-padding-x py-100 rounded-input',
        'border-(length:--border-width-hairline) border-border-default bg-surface-default',
        'font-sans text-md text-text-default placeholder:text-text-muted',
        'focus:outline-none focus:border-accent-default',
      ].join(' ')}
    />
  );
});
