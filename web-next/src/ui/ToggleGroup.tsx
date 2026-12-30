import { Toggle } from '@base-ui/react/toggle';
import { ToggleGroup as BaseToggleGroup } from '@base-ui/react/toggle-group';
import { cva } from 'class-variance-authority';

// A short row of choices of which one is on, that applies at once: a
// timeline's Day, Week or Month (spec 036, T036). As web/'s ToggleGroup: Base
// UI announces each as a toggle button, and the arrow keys move between them
// without choosing, so passing by one saves nothing.
//
// Owns its look: no className or style from where it is used. Every string is
// the caller's, already translated.

export type ToggleGroupProps<V extends string> = {
  /** What is chosen here: "Scale". */
  label: string;
  items: readonly { value: V; label: string }[];
  value: V;
  onChange: (value: V) => void;
  /** On a phone. */
  finger?: boolean;
};

const group = cva('inline-flex shrink-0 rounded-button border-(length:--button-border-width) border-border-default', {
  // For a finger the edge comes on top: each choice is 44 px by itself.
  variants: { finger: { true: '', false: 'h-button-height-sm' } },
});
const item = cva(
  [
    'inline-flex cursor-pointer items-center justify-center rounded-button font-mono font-button tracking-label leading-none whitespace-nowrap',
    'text-text-muted transition-colors duration-(--motion-duration-base) hover:text-text-default data-pressed:bg-active data-pressed:text-text-default',
    'focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus',
  ],
  { variants: { finger: { true: 'h-button-height-finger min-w-button-height-finger px-button-padding-x-finger text-button-finger', false: 'h-full px-button-padding-x-sm text-button-sm' } } },
);

export function ToggleGroup<V extends string>({ label, items, value, onChange, finger = false }: ToggleGroupProps<V>) {
  return (
    // Pressing the one that is on leaves it on: Base UI would empty the group.
    <BaseToggleGroup aria-label={label} value={[value]} onValueChange={(next) => next.length > 0 && onChange(next[next.length - 1] as V)} className={group({ finger })}>
      {items.map((it) => (
        <Toggle key={it.value} value={it.value} className={item({ finger })}>
          {it.label}
        </Toggle>
      ))}
    </BaseToggleGroup>
  );
}
