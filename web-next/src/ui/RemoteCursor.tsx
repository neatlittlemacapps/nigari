import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { cva } from 'class-variance-authority';
import type { Tone } from './Avatar';

// Where someone else is in the text you are editing (spec 033, T038): their
// selection, underlined, and their caret, a line in their tone with their name
// above it. Drawn inline in the text by the editor (slate-yjs decorations),
// so nothing is positioned by hand and it moves with the text.
//
// The tone is the person's tone from Avatar's toneFor(), so their cursor and
// their avatar in the header match. Owns its look: no className or style
// from where it is used.

// An inline span's border is as tall as the line's text, so the caret is
// that border, on an empty span; nothing is placed by hand.
const caretLine = cva('pointer-events-none relative border-l-(length:--focus-width)', {
  variants: {
    tone: {
      blue: 'border-data-blue-strong',
      red: 'border-data-red-strong',
      green: 'border-data-green-strong',
      purple: 'border-data-purple-strong',
      teal: 'border-data-teal-strong',
      orange: 'border-data-orange-strong',
      pink: 'border-data-pink-strong',
      yellow: 'border-data-yellow-strong',
    },
  },
});

const caretName = cva(
  'pointer-events-none absolute bottom-full rounded-sm px-50 font-sans text-2xs font-button leading-body whitespace-nowrap text-surface-default select-none',
  {
    variants: {
      tone: {
        blue: 'bg-data-blue-strong',
        red: 'bg-data-red-strong',
        green: 'bg-data-green-strong',
        purple: 'bg-data-purple-strong',
        teal: 'bg-data-teal-strong',
        orange: 'bg-data-orange-strong',
        pink: 'bg-data-pink-strong',
        yellow: 'bg-data-yellow-strong',
      },
      // Which way the name runs from the caret: on, or back over the text.
      back: { true: 'right-0', false: '' },
    },
  },
);

// Underlined in their tone rather than tinted: a tint would need an opacity
// on a data colour, which no token gives, and the person's own selection
// keeps the browser's highlight to itself.
const tint = cva('border-b-(length:--focus-width)', {
  variants: {
    tone: {
      blue: 'border-data-blue-soft',
      red: 'border-data-red-soft',
      green: 'border-data-green-soft',
      purple: 'border-data-purple-soft',
      teal: 'border-data-teal-soft',
      orange: 'border-data-orange-soft',
      pink: 'border-data-pink-soft',
      yellow: 'border-data-yellow-soft',
    },
  },
});

/** Someone's caret, at the end of the text it follows. */
export function RemoteCaret({ name, tone }: { name: string; tone: Tone }) {
  const line = useRef<HTMLSpanElement>(null);
  const tag = useRef<HTMLSpanElement>(null);
  const [back, setBack] = useState(false);
  // Near the right edge the name runs back over the text: past the edge it
  // made a phone's page scroll sideways (found by the catalogue at 390 px).
  // A name with no room before the caret either stays as it is.
  const place = () => {
    if (!line.current || !tag.current) return;
    const at = line.current.getBoundingClientRect().left;
    const width = tag.current.offsetWidth;
    setBack(at + width > document.documentElement.clientWidth && at >= width);
  };
  useLayoutEffect(place);
  // The caret also moves without being drawn again (code review): text typed
  // before it in the same block, a phone turned, a panel opened beside it.
  useLayoutEffect(() => {
    let block = line.current!.parentElement!;
    while (block.parentElement && getComputedStyle(block).display.startsWith('inline')) block = block.parentElement;
    const typed = new MutationObserver(place);
    typed.observe(block, { subtree: true, childList: true, characterData: true });
    const sized = new ResizeObserver(place);
    sized.observe(block);
    window.addEventListener('resize', place);
    return () => {
      typed.disconnect();
      sized.disconnect();
      window.removeEventListener('resize', place);
    };
  }, []);
  return (
    <span ref={line} contentEditable={false} aria-hidden="true" className={caretLine({ tone })}>
      <span ref={tag} className={caretName({ tone, back })}>
        {name}
      </span>
      {'\u2060'}
    </span>
  );
}

/** Text someone else has selected. */
export function RemoteSelection({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={tint({ tone })}>{children}</span>;
}
