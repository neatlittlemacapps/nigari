import { forwardRef, type ComponentPropsWithoutRef } from 'react';
import { Field as BaseField } from '@base-ui/react/field';
import { Input } from '@base-ui/react/input';

// A labelled text field (spec 032), from shadcn's Base UI field: the label is
// tied to the input, the input is control.height tall, and an error is tied
// to the field it concerns, never shown beside it untied (the shell's audit,
// PR #1240: a refused sign-in said so in a paragraph no field pointed at).
//
// `error` shows the message under this field, marks it invalid and names the
// message as its description; one cannot be had without the other.
// `errorFrom` names another field (its `name`) whose message also describes
// this one, which is then marked invalid too: a wrong password is about the
// email as well, and is said once (research R5).
//
// Owns its look: no className or style from where it is used.

export type FieldProps = Omit<ComponentPropsWithoutRef<'input'>, 'className' | 'style' | 'children' | 'name' | 'size'> & {
  /** Also the base of the ids a message is found by. */
  name: string;
  /** The visible label, already translated. */
  label: string;
  /** The message, already translated; set, the field is invalid. */
  error?: string;
  /** The `name` of the field whose error also describes this one. */
  errorFrom?: string;
};

/** The id of a field's message, so another field can point at it. */
export const errorId = (name: string) => `field-${name}-error`;

export const Field = forwardRef<HTMLInputElement, FieldProps>(function Field({ name, label, error, errorFrom, ...input }, ref) {
  const invalid = !!error || !!errorFrom;
  const describedBy = [error ? errorId(name) : null, errorFrom ? errorId(errorFrom) : null].filter(Boolean).join(' ') || undefined;
  return (
    <BaseField.Root name={name} invalid={invalid} className="flex flex-col gap-150">
      <BaseField.Label className="text-xs text-text-muted">{label}</BaseField.Label>
      <Input
        ref={ref}
        {...input}
        name={name}
        // Written here rather than left to Base UI's Field, which only knows
        // its own message: errorFrom points at another field's.
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        className={[
          'h-control-height w-full px-input-padding-x rounded-input',
          'border-(length:--border-width-hairline) border-border-default bg-surface-default',
          'font-sans text-md text-text-default placeholder:text-text-muted',
          // The edge in the accent, no ring: a browser counts a text field as
          // keyboard-focused however it was reached (web/src/ui/Field.css).
          'focus:outline-none focus:border-accent-default',
          'aria-invalid:border-danger data-disabled:opacity-(--button-disabled-opacity)',
        ].join(' ')}
      />
      {error && (
        // match: shown whenever `error` is set; the caller decides what is wrong.
        <BaseField.Error id={errorId(name)} match className="text-xs text-danger">
          {error}
        </BaseField.Error>
      )}
    </BaseField.Root>
  );
});
