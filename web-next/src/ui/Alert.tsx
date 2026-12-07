import type { ReactNode } from 'react';

// A message about a whole form or screen (spec 032): read out as soon as it
// appears (role="alert"), in the danger role, on its own hairline. An error
// about one field is that Field's `error` instead, so it is tied to the field
// (research R5); this is for what concerns no field: a disabled account, too
// many attempts, the server out of reach. Owns its look: no className or style.

export type AlertProps = {
  /** The message, already translated. */
  children: ReactNode;
};

export function Alert({ children }: AlertProps) {
  return (
    <p
      role="alert"
      className="rounded-input border-(length:--border-width-hairline) border-danger px-input-padding-x py-input-padding-y text-sm text-danger"
    >
      {children}
    </p>
  );
}
