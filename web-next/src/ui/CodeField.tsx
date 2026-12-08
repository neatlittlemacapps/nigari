import { forwardRef, type ComponentPropsWithoutRef } from 'react';
import { Field as BaseField } from '@base-ui/react/field';

// A labelled box for source text (spec 033, T052: a diagram's Mermaid code):
// several lines, monospace, no spell check, taller by dragging its corner.
// Field's sibling, with the same label, edge and focus; `hint` is a muted
// line under the box tied to it as its description, and `error` marks it
// invalid as Field's does.
//
// Owns its look: no className or style from where it is used.

export type CodeFieldProps = Omit<ComponentPropsWithoutRef<'textarea'>, 'className' | 'style' | 'children' | 'name' | 'spellCheck'> & {
  name: string;
  /** The visible label, already translated. */
  label: string;
  /** A muted line under the box, already translated. */
  hint?: string;
  /** The message, already translated; set, the box is invalid. */
  error?: string;
};

export const CodeField = forwardRef<HTMLTextAreaElement, CodeFieldProps>(function CodeField({ name, label, hint, error, rows = 6, ...area }, ref) {
  const hintId = `code-${name}-hint`;
  const errorId = `code-${name}-error`;
  const describedBy = [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ') || undefined;
  return (
    <BaseField.Root name={name} invalid={!!error} className="flex flex-col gap-150">
      <BaseField.Label className="text-xs text-text-muted">{label}</BaseField.Label>
      <BaseField.Control
        render={<textarea ref={ref} rows={rows} spellCheck={false} {...area} />}
        aria-invalid={!!error || undefined}
        aria-describedby={describedBy}
        className={[
          'w-full resize-y px-input-padding-x py-100 rounded-input',
          'border-(length:--border-width-hairline) border-border-default bg-surface-default',
          'font-mono text-sm text-text-default placeholder:text-text-muted',
          'focus:outline-none focus:border-accent-default',
          'aria-invalid:border-danger data-disabled:opacity-(--button-disabled-opacity)',
        ].join(' ')}
      />
      {error && (
        <BaseField.Error id={errorId} match className="text-xs text-danger">
          {error}
        </BaseField.Error>
      )}
      {hint && (
        <span id={hintId} className="text-xs text-text-muted">
          {hint}
        </span>
      )}
    </BaseField.Root>
  );
});
