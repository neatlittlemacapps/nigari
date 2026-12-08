import type { MouseEvent, ReactNode } from 'react';
import { Button as BaseButton } from '@base-ui/react/button';

// A button that is only an icon (spec 033, T037): a toggle block's arrow in
// the editor, and later the block handle. Its name is read out (`label`) and
// shown as the tooltip. `expanded` makes it a disclosure: read out as open or
// closed, the icon turned a quarter when open. From Base UI's button, as
// Button is; the look is Button's low emphasis, square.
//
// Owns its look: no className or style from where it is used.

export type IconButtonProps = {
  /** Already translated. */
  label: string;
  onPress: () => void;
  expanded?: boolean;
  children: ReactNode;
  /** The editor keeps its selection where it was. */
  onMouseDown?: (e: MouseEvent) => void;
};

export function IconButton({ label, onPress, expanded, children, onMouseDown }: IconButtonProps) {
  return (
    <BaseButton
      type="button"
      aria-label={label}
      title={label}
      aria-expanded={expanded}
      onMouseDown={onMouseDown}
      onClick={onPress}
      className={[
        'inline-flex size-button-height-xs shrink-0 items-center justify-center cursor-pointer rounded-sm',
        'bg-transparent text-text-muted hover:bg-hover hover:text-text-default',
        'focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus focus-visible:outline-offset-(length:--focus-offset)',
      ].join(' ')}
    >
      {children}
    </BaseButton>
  );
}
