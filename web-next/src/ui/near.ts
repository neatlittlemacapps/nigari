import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { scrollParent } from '../../../web/src/dragScroll';

// Long tables and boards draw only what is near the screen (spec 035, R4;
// spec 036, R10), a block of rows or cards at a time (blocks, tableGrid.ts).

/** Whether a block of rows is near the screen, and the height it takes while
 *  it is not drawn. `held` keeps it drawn wherever the screen is; `aside`: it may
 *  also be out of sight sideways, in a box that scrolls (a board's columns). */
export function useNear(windowed: boolean, held: boolean, count: number, guess: number, first: boolean, aside = false) {
  const [el, setEl] = useState<HTMLElement | null>(null);
  // Windowing can start under someone's eyes, when the 201st row arrives: a
  // block that is drawn stays until the observer has said where it is.
  const [near, setNear] = useState(first || !windowed);
  const perRow = useRef(guess);
  const drawn = !windowed || near || held;
  useEffect(() => {
    if (!windowed || !el) {
      setNear((was) => was || !windowed);
      return;
    }
    // The block is watched against what scrolls it, one screen ahead.
    // A browser without scrollMargin draws a column as it comes into sight.
    const ahead: IntersectionObserverInit & { scrollMargin?: string } = { root: scrollParent(el), rootMargin: '100% 0px' };
    if (aside) ahead.scrollMargin = '0px 100%';
    const io = new IntersectionObserver((entries) => setNear(entries[entries.length - 1].isIntersecting), ahead);
    io.observe(el);
    return () => io.disconnect();
  }, [windowed, el, aside]);
  useLayoutEffect(() => {
    if (drawn && el && count) perRow.current = el.getBoundingClientRect().height / count;
  });
  return { ref: setEl, drawn, height: Math.round(perRow.current * count) };
}
