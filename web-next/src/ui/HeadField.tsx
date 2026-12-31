import { forwardRef, useImperativeHandle, useLayoutEffect, useRef } from 'react';
import { cva } from 'class-variance-authority';

// A page's title and its description, as fields that look like the text they
// hold (spec 037, T003): no box, as wide as the page, as high as the text.
// Pointing at one draws a line at its foot, and while it is typed in that
// line has the focus colour, so writing looks different from reading (web/'s
// #268, WCAG 2.4.7). web/ also lays a wash that reaches past the text; that
// takes a negative margin, which no token gives.
//
// The title is a heading and one line of text: Enter leaves it (`onEnter`) and
// a pasted line break becomes a space. It wraps, whatever its length. The
// description may hold line breaks.
//
// `readOnly` shows the text alone, no field. Owns its look: no className or
// style from where it is used, and every word is the caller's.

export type HeadFieldProps = {
  kind: 'title' | 'description';
  /** The heading's level: 1, or 2 beside another page. */
  level?: 1 | 2;
  /** The field's name, read out. */
  label: string;
  value: string;
  /** Shown while it is empty; what a title without one is called. */
  placeholder: string;
  readOnly?: boolean;
  /** The most characters it takes. */
  most?: number;
  autoFocus?: boolean;
  onChange?: (value: string) => void;
  onEnter?: () => void;
  onFocus?: () => void;
  onBlur?: () => void;
};

const look = cva('m-0 block w-full break-words whitespace-pre-wrap', {
  variants: {
    kind: { title: 'font-mono text-display font-button', description: 'font-sans text-lg leading-body' },
    empty: { true: 'text-text-muted', false: '' },
  },
  compoundVariants: [
    { kind: 'title', empty: false, class: 'text-text-default' },
    { kind: 'description', empty: false, class: 'text-text-muted' },
  ],
});
const field = cva(
  'block w-full resize-none overflow-hidden field-sizing-content border-b-(length:--focus-width) border-transparent bg-transparent outline-none placeholder:text-text-muted hover:border-border-default focus:border-focus',
  {
    variants: { kind: { title: 'font-mono text-display font-button text-text-default', description: 'font-sans text-lg leading-body text-text-muted' } },
  },
);

/** Chrome and Safari make a field as high as its text by themselves. */
const SIZES_ITSELF = typeof CSS !== 'undefined' && CSS.supports?.('field-sizing', 'content');

export const HeadField = forwardRef<HTMLTextAreaElement, HeadFieldProps>(function HeadField({ kind, level = 1, label, value, placeholder, readOnly, most, autoFocus, onChange, onEnter, onFocus, onBlur }, ref) {
  const own = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(ref, () => own.current!, []);
  useLayoutEffect(() => {
    const el = own.current;
    if (SIZES_ITSELF || !el) return;
    const fit = () => {
      el.style.height = 'auto';
      el.style.height = `${el.scrollHeight}px`;
    };
    fit();
    // Narrower, it takes more lines without a letter changed. The parent is
    // watched, not the field: fit() changes the field's own height.
    const watch = new ResizeObserver(fit);
    watch.observe(el.parentElement!);
    return () => watch.disconnect();
  }, [value]);

  const Heading = `h${level}` as 'h1' | 'h2';
  if (readOnly) {
    if (kind === 'description') return <p className={look({ kind, empty: false })}>{value}</p>;
    return <Heading className={look({ kind, empty: !value })}>{value || placeholder}</Heading>;
  }
  const box = (
    <textarea
      ref={own}
      rows={1}
      aria-label={label}
      value={value}
      placeholder={placeholder}
      maxLength={most}
      autoFocus={autoFocus}
      className={field({ kind })}
      onChange={(e) => onChange?.(kind === 'title' ? e.target.value.replace(/\s*[\r\n]+\s*/g, ' ') : e.target.value)}
      onKeyDown={(e) => {
        // Enter that ends a word being composed is not the person's Enter.
        if (kind !== 'title' || e.key !== 'Enter' || e.nativeEvent.isComposing) return;
        e.preventDefault();
        onEnter?.();
      }}
      onFocus={onFocus}
      onBlur={onBlur}
    />
  );
  // Named by what is written, as a heading is: a field in it says only its
  // own name.
  return kind === 'title' ? <Heading aria-label={value || placeholder} className="m-0 flex">{box}</Heading> : box;
});
