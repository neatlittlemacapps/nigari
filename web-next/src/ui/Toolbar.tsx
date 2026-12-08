import type { ReactNode } from 'react';
import { Toolbar as BaseToolbar } from '@base-ui/react/toolbar';
import { cva } from 'class-variance-authority';

// A row of commands (spec 033, T037), from shadcn's Base UI toolbar: the
// editor's text toolbar, floating over a selection on a desktop and above the
// keyboard on a phone (mockup C3). Base UI gives the toolbar role and the
// arrow keys between its buttons, so it is one Tab stop.
//
// Owns its look: no className or style from where it is used. Its buttons
// are the one Button with `inToolbar` (and `size="touch"` for a finger).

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

export function ToolbarSeparator() {
  return <BaseToolbar.Separator className="mx-50 h-button-icon-size-md w-(--border-width-hairline) bg-border-default" />;
}

/** Pushes the buttons after it to the far end of a `bar`. */
export function ToolbarSpacer() {
  return <span aria-hidden="true" className="ml-auto" />;
}
