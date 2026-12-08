import type { MouseEvent } from 'react';
import { Checkbox as BaseCheckbox } from '@base-ui/react/checkbox';

// A checkbox (spec 033, T037), from shadcn's Base UI checkbox: the box of a
// to-do in the editor. Base UI gives the role, the keyboard (Space) and the
// checked state as data-checked, which the look reads. It owns its look: no
// className or style from where it is used.

export type CheckboxProps = {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  /** What the box is about, already translated: the box has no visible label. */
  label: string;
  disabled?: boolean;
  /** The editor keeps its selection where it was: a press on the box must not
   *  move the text cursor into it. */
  onMouseDown?: (e: MouseEvent) => void;
};

export function Checkbox({ checked, onCheckedChange, label, disabled, onMouseDown }: CheckboxProps) {
  return (
    <BaseCheckbox.Root
      checked={checked}
      onCheckedChange={(value) => onCheckedChange(value)}
      disabled={disabled}
      aria-label={label}
      onMouseDown={onMouseDown}
      className={[
        'inline-flex size-button-icon-size-md shrink-0 items-center justify-center cursor-pointer',
        'rounded-sm border-(length:--border-width-hairline) border-border-strong bg-surface-raised',
        'data-checked:border-primary data-checked:bg-primary',
        'focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus focus-visible:outline-offset-(length:--focus-offset)',
        'data-disabled:cursor-default',
      ].join(' ')}
    >
      <BaseCheckbox.Indicator className="flex text-on-primary">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true" className="size-button-icon-size-sm">
          <path d="M5 12l5 5 9-10" />
        </svg>
      </BaseCheckbox.Indicator>
    </BaseCheckbox.Root>
  );
}
