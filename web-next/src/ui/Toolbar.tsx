import type { ReactNode } from 'react';
import { Toolbar as BaseToolbar } from '@base-ui/react/toolbar';
import { cva } from 'class-variance-authority';

// A row of commands (spec 033, T037), from shadcn's Base UI toolbar: the
// editor's text toolbar, floating over a selection on a desktop and above the
// keyboard on a phone (mockup C3). Base UI gives the toolbar role and the
// arrow keys between its buttons, so it is one Tab stop.
//
// Owns its look: no className or style from where it is used. `size` is the
// only variation: `sm` for a pointer, `touch` for a finger (44 px).

export type ToolbarSize = 'sm' | 'touch';

export type ToolbarProps = {
  /** For a keyboard shortcut that moves focus into it (the editor's Alt+F10). */
  id?: string;
  /** What the toolbar is for, already translated. */
  label: string;
  /** `bar`: a band across the screen's width (a phone, above the keyboard);
   *  `floating`: a raised panel (inside a Floating). */
  surface: 'bar' | 'floating';
  children: ReactNode;
};

const root = cva('flex items-center gap-50', {
  variants: {
    surface: {
      bar: 'w-full px-100 py-100 border-t-(length:--border-width-hairline) border-border-default bg-surface-raised',
      floating: 'p-50',
    },
  },
});

export function Toolbar({ id, label, surface, children }: ToolbarProps) {
  return (
    <BaseToolbar.Root id={id} aria-label={label} className={root({ surface })}>
      {children}
    </BaseToolbar.Root>
  );
}

const button = cva(
  [
    'inline-flex items-center justify-center gap-button-gap cursor-pointer rounded-sm',
    'font-sans text-sm text-text-default bg-transparent hover:bg-hover',
    'aria-pressed:bg-active',
    'focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus focus-visible:outline-offset-(length:--focus-offset)',
    'data-disabled:opacity-(--button-disabled-opacity) data-disabled:cursor-default',
  ],
  {
    variants: {
      size: {
        sm: 'h-button-height-sm min-w-button-height-sm px-100',
        touch: 'h-button-height-touch min-w-button-height-touch px-150',
      },
    },
  },
);

export type ToolbarButtonProps = {
  /** The command's name, already translated: read out, and the tooltip. */
  label: string;
  /** Set for an on/off command (bold): read out as pressed or not. */
  pressed?: boolean;
  size?: ToolbarSize;
  onPress: () => void;
  /** An icon or a short mark; `label` is what is read out. */
  children: ReactNode;
  /** Shown beside the icon (a command with a word, "Link"). */
  text?: string;
};

export function ToolbarButton({ label, pressed, size = 'sm', onPress, children, text }: ToolbarButtonProps) {
  return (
    <BaseToolbar.Button
      aria-label={text ? undefined : label}
      title={label}
      aria-pressed={pressed}
      // The editor keeps its selection: a mouse press must not take focus
      // from the text, or the command would act on nothing.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onPress}
      className={button({ size })}
    >
      {children}
      {text}
    </BaseToolbar.Button>
  );
}

export function ToolbarSeparator() {
  return <BaseToolbar.Separator className="mx-50 h-button-icon-size-md w-(--border-width-hairline) bg-border-default" />;
}

/** Pushes the buttons after it to the far end of a `bar`. */
export function ToolbarSpacer() {
  return <span aria-hidden="true" className="ml-auto" />;
}
