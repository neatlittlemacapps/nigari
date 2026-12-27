import type { ReactNode } from 'react';
import { cva } from 'class-variance-authority';

// A message about a whole form or screen (spec 032): read out as soon as it
// appears (role="alert"), in the danger role, on its own hairline. An error
// about one field is that Field's `error` instead, so it is tied to the field
// (research R5); this is for what concerns no field: a disabled account, too
// many attempts, the server out of reach. A `note` says that something was
// done (a row went to the trash): no error, and read when it suits. Owns its look: no className or style.

export type AlertProps = {
  /** The message, already translated. */
  children: ReactNode;
  tone?: 'danger' | 'note';
};

const look = cva('m-0 rounded-input border-(length:--border-width-hairline) px-input-padding-x py-input-padding-y text-sm', {
  variants: { tone: { danger: 'border-danger text-danger', note: 'border-border-default text-text-default' } },
});

export function Alert({ children, tone = 'danger' }: AlertProps) {
  return (
    <p role={tone === 'danger' ? 'alert' : 'status'} className={look({ tone })}>
      {children}
    </p>
  );
}
