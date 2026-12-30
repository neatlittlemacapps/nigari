import { forwardRef, type ComponentPropsWithoutRef, type ReactNode } from 'react';
import { Button as BaseButton } from '@base-ui/react/button';
import { Toolbar as BaseToolbar } from '@base-ui/react/toolbar';
import { cva } from 'class-variance-authority';

// The button of the new interface (spec 032), from shadcn's Base UI button,
// set like web/src/ui/Button (spec 020): how much it stands out (emphasis),
// what it does (tone) and how big it is (size), each a prop with fixed values.
//
// It owns its look (owner, 2026-12-04): no className and no style from where
// it is used; a new look is a new prop value here. shadcn's cn() and
// tailwind-merge are gone with className: nothing from outside is merged.
// Every class names a token through theme.css (check-ui.mjs refuses any
// other), so the values are the current frontend's: heights, paddings, radius
// and type from the `button` tokens, colours from spec 019's roles.
// Behaviour is Base UI's: a disabled button ignores clicks and carries
// data-disabled, which the look reads.
//
// The one button (owner, 2026-12-08: "one button with a couple of
// properties"). Slice 2 of spec 033 had grown three: this one, an IconButton
// and a ToolbarButton, each with its own sizes and hover. They are this one
// now: `icon` and `label` make an icon button, `pressed` an on/off command,
// `inToolbar` one of a Toolbar's buttons, `keepFocus` a button the editor
// presses without losing its selection.

/** high: filled, the one main action of a screen. medium: an outline, the
 *  default. low: a background on hover only. */
export type ButtonEmphasis = 'high' | 'medium' | 'low';
/** neutral: most buttons. primary: the accent. destructive: deletes or removes
 *  something that cannot simply be undone. */
export type ButtonTone = 'neutral' | 'primary' | 'destructive';
/** md lines up with inputs (control.height); sm for toolbars and dense rows;
 *  xs for an icon inside a line of text (a toggle's arrow); touch for a
 *  thumb inside a phone's dense row; finger for the phone's text toolbar
 *  above the keyboard, 44px (#1380). */
export type ButtonSize = 'xs' | 'sm' | 'md' | 'touch' | 'finger';

// Colours are set once per emphasis and tone, never as a default that a
// variant overrides: with no tailwind-merge, two classes for one property both
// reach the stylesheet, and Tailwind's order, not the variant, decides. A base
// bg-transparent came after bg-primary there and every button lost its fill
// (found by the ux-ui-audit; check-ui.mjs now refuses such a pair).
const look = cva(
  [
    'inline-flex items-center justify-center gap-button-gap whitespace-nowrap cursor-pointer',
    'border-(length:--button-border-width) rounded-button',
    // Labels in the mono face, as every button of the current frontend.
    'font-mono font-button tracking-label leading-none',
    'transition-colors duration-(--motion-duration-base)',
    'focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus focus-visible:outline-offset-(length:--focus-offset)',
    'data-disabled:opacity-(--button-disabled-opacity) data-disabled:cursor-default',
  ],
  {
    variants: {
      emphasis: { high: '', medium: '', low: '' },
      tone: { neutral: '', primary: '', destructive: '' },
      size: {
        xs: 'h-button-height-xs text-button-xs',
        sm: 'h-button-height-sm text-button-sm',
        md: 'h-button-height-md text-button-md',
        touch: 'h-button-height-touch text-button-touch',
        finger: 'h-button-height-finger text-button-finger',
      },
      iconOnly: { true: '', false: '' },
      // In a row it gives way, in a column it stays within it.
      cut: { true: 'min-w-0 max-w-full', false: '' },
    },
    compoundVariants: [
      // With a label: the size's padding. An icon alone: a square, as wide as
      // it is high, with no padding (Tailwind's reset gives a button none).
      // Each set once: two padding classes would leave the choice to
      // Tailwind's order (check-ui.mjs refuses the pair).
      { iconOnly: false, size: 'xs', class: 'px-button-padding-x-xs' },
      { iconOnly: false, size: 'sm', class: 'px-button-padding-x-sm' },
      { iconOnly: false, size: 'md', class: 'px-button-padding-x-md' },
      { iconOnly: false, size: 'touch', class: 'px-button-padding-x-touch' },
      { iconOnly: false, size: 'finger', class: 'px-button-padding-x-finger' },
      { iconOnly: true, size: 'xs', class: 'w-button-height-xs' },
      { iconOnly: true, size: 'sm', class: 'w-button-height-sm' },
      { iconOnly: true, size: 'md', class: 'w-button-height-md' },
      { iconOnly: true, size: 'touch', class: 'w-button-height-touch' },
      { iconOnly: true, size: 'finger', class: 'w-button-height-finger' },
      // High: filled. Neutral is the ink pill, the loudest thing on a page of
      // ink on paper.
      {
        emphasis: 'high',
        tone: 'neutral',
        class:
          'border-transparent bg-pill-default text-pill-text hover:not-data-disabled:bg-pill-hover hover:not-data-disabled:shadow-glow active:not-data-disabled:bg-pill-default',
      },
      {
        emphasis: 'high',
        tone: 'primary',
        class: 'border-transparent bg-primary text-on-primary hover:not-data-disabled:bg-primary-hover active:not-data-disabled:bg-primary-pressed',
      },
      {
        emphasis: 'high',
        tone: 'destructive',
        class:
          'border-transparent bg-destructive text-on-destructive hover:not-data-disabled:bg-destructive-hover active:not-data-disabled:bg-destructive-pressed',
      },
      // Medium: an outline. Low: nothing until hover.
      {
        emphasis: 'medium',
        tone: 'neutral',
        class:
          'border-border-default bg-transparent text-text-default hover:not-data-disabled:bg-hover hover:not-data-disabled:border-border-strong active:not-data-disabled:bg-active',
      },
      {
        emphasis: 'low',
        tone: 'neutral',
        // aria-pressed: an on/off command that is on (bold, in a toolbar).
        class:
          'border-transparent bg-transparent text-text-default hover:not-data-disabled:bg-hover active:not-data-disabled:bg-active aria-pressed:bg-active',
      },
      // The tinted tones of medium and low: their own colour at rest, a wash of
      // it on hover with the text one step further (the hover role), the pair
      // the token build checks for contrast (spec 020, R5).
      { emphasis: 'medium', tone: 'primary', class: 'border-primary' },
      { emphasis: 'low', tone: 'primary', class: 'border-transparent' },
      { emphasis: 'medium', tone: 'destructive', class: 'border-destructive' },
      { emphasis: 'low', tone: 'destructive', class: 'border-transparent' },
      {
        emphasis: ['medium', 'low'],
        tone: 'primary',
        class:
          'bg-transparent text-primary hover:not-data-disabled:bg-primary-subtle hover:not-data-disabled:text-primary-hover active:not-data-disabled:bg-primary-subtle',
      },
      {
        emphasis: ['medium', 'low'],
        tone: 'destructive',
        class:
          'bg-transparent text-destructive hover:not-data-disabled:bg-destructive-subtle hover:not-data-disabled:text-destructive-hover active:not-data-disabled:bg-destructive-subtle',
      },
    ],
  },
);

type Common = Omit<ComponentPropsWithoutRef<typeof BaseButton>, 'className' | 'style' | 'render' | 'children'> & {
  emphasis?: ButtonEmphasis;
  tone?: ButtonTone;
  size?: ButtonSize;
  /** Shown before the label, or alone (then `label` names it). */
  icon?: ReactNode;
  /** An on/off command: read out as pressed or not, and drawn on when on.
   *  Leave it undefined for a plain button. */
  pressed?: boolean;
  /** One of a Toolbar's buttons: Base UI moves between them with the arrow
   *  keys, so the toolbar is one Tab stop. */
  inToolbar?: boolean;
  /** A press keeps focus where it was: the editor's toolbars and blocks act
   *  on the selection, which a button taking focus would lose. */
  keepFocus?: boolean;
  /** Its label is somebody's own text, of any length: it gives way to what
   *  stands beside it, and its label is cut off. */
  cut?: boolean;
};

/** With children, the label is what it shows. Without, it is an icon button:
 *  `icon` is required, and `label`, already translated, is read out and shown
 *  as the tooltip (an icon alone has no name). */
export type ButtonProps = Common & ({ children: ReactNode; label?: never } | { children?: undefined; icon: ReactNode; label: string });

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { emphasis = 'medium', tone = 'neutral', size = 'md', icon, label, pressed, inToolbar, keepFocus, cut = false, children, type = 'button', onMouseDown, ...rest },
  ref,
) {
  const iconOnly = label !== undefined && (children === undefined || children === null || children === false);
  const Root = inToolbar ? BaseToolbar.Button : BaseButton;
  // The caller's props first, the look last: a className slipped past the type
  // (a spread from a trigger) cannot replace it.
  return (
    <Root
      ref={ref}
      type={type}
      {...rest}
      // With a visible label, a caller's aria-label still names it when the
      // label alone says too little: a comment mark's "2" is "2 comments".
      aria-label={iconOnly ? label : rest['aria-label']}
      title={iconOnly ? label : undefined}
      aria-pressed={pressed}
      onMouseDown={(e) => {
        if (keepFocus) e.preventDefault();
        onMouseDown?.(e);
      }}
      className={look({ emphasis, tone, size, iconOnly, cut })}
    >
      {icon && (
        <span aria-hidden="true" className="flex">
          {icon}
        </span>
      )}
      {/* Room above and below: a line this tight would cut off a p. */}
      {cut ? <span className="min-w-0 truncate py-50">{children}</span> : children}
    </Root>
  );
});
