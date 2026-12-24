import type { MouseEvent } from 'react';
import { Checkbox as BaseCheckbox } from '@base-ui/react/checkbox';
import { cva } from 'class-variance-authority';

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
  /** md: the box. finger: the same box in a 44px target, for a phone's row. */
  size?: 'md' | 'finger';
  /** Where the box stands in the finger form's target: `start` in line with
   *  values above and below it. */
  align?: 'center' | 'start';
  /** The editor keeps its selection where it was: a press on the box must not
   *  move the text cursor into it. */
  onMouseDown?: (e: MouseEvent) => void;
};

const shape = 'inline-flex size-button-icon-size-md shrink-0 items-center justify-center rounded-sm border-(length:--border-width-hairline)';
// The finger form's target is the control; the box in it is drawn from the prop.
const fingerBox = cva(shape, { variants: { checked: { true: 'border-primary bg-primary', false: 'border-border-strong bg-surface-raised' } } });
const ring = 'focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus focus-visible:outline-offset-(length:--focus-offset)';

const fingerTarget = cva(`inline-flex size-button-height-finger shrink-0 items-center rounded-sm cursor-pointer data-disabled:cursor-default ${ring}`, {
  variants: { align: { center: 'justify-center', start: 'justify-start' } },
});

export function Checkbox({ checked, onCheckedChange, label, disabled, size = 'md', align = 'center', onMouseDown }: CheckboxProps) {
  const tick = (
    <BaseCheckbox.Indicator className="flex text-on-primary">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true" className="size-button-icon-size-sm">
        <path d="M5 12l5 5 9-10" />
      </svg>
    </BaseCheckbox.Indicator>
  );
  const finger = size === 'finger';
  return (
    <BaseCheckbox.Root
      checked={checked}
      onCheckedChange={(value) => onCheckedChange(value)}
      disabled={disabled}
      aria-label={label}
      onMouseDown={onMouseDown}
      className={
        finger
          ? fingerTarget({ align })
          : `${shape} border-border-strong bg-surface-raised cursor-pointer data-checked:border-primary data-checked:bg-primary data-disabled:cursor-default ${ring}`
      }
    >
      {finger ? <span className={fingerBox({ checked })}>{tick}</span> : tick}
    </BaseCheckbox.Root>
  );
}
