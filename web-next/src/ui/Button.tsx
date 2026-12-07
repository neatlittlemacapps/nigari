import { forwardRef, type ComponentPropsWithoutRef } from 'react';
import { Button as BaseButton } from '@base-ui/react/button';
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

/** high: filled, the one main action of a screen. medium: an outline, the
 *  default. low: a background on hover only. */
export type ButtonEmphasis = 'high' | 'medium' | 'low';
/** neutral: most buttons. primary: the accent. destructive: deletes or removes
 *  something that cannot simply be undone. */
export type ButtonTone = 'neutral' | 'primary' | 'destructive';
/** md lines up with inputs (control.height); sm for toolbars and dense rows.
 *  Both are larger than the 24 px a pointer target needs at least. */
export type ButtonSize = 'sm' | 'md';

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
        sm: 'h-button-height-sm px-button-padding-x-sm text-button-sm',
        md: 'h-button-height-md px-button-padding-x-md text-button-md',
      },
    },
    compoundVariants: [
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
        class: 'border-transparent bg-transparent text-text-default hover:not-data-disabled:bg-hover active:not-data-disabled:bg-active',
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

export type ButtonProps = Omit<ComponentPropsWithoutRef<typeof BaseButton>, 'className' | 'style' | 'render'> & {
  emphasis?: ButtonEmphasis;
  tone?: ButtonTone;
  size?: ButtonSize;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { emphasis = 'medium', tone = 'neutral', size = 'md', type = 'button', ...rest },
  ref,
) {
  // The caller's props first, the look last: a className slipped past the type
  // (a spread from a trigger) cannot replace it.
  return <BaseButton ref={ref} type={type} {...rest} className={look({ emphasis, tone, size })} />;
});
