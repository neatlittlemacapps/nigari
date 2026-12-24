import { useEffect, type RefObject } from 'react';
import type { SlateEditor } from 'platejs';
import { useEditorSelector } from 'platejs/react';
import { scrollParent } from '../../../web/src/dragScroll';
import { caretRect } from './SlashMenu';

// On a phone the text toolbar is fixed above the keyboard (ui/KeyboardBar,
// #1357), over the page. The browser scrolls the caret into the visible part
// of the screen, which ends at the keyboard, so the line being typed could
// sit right behind the bar (review). After each move of the caret, and each
// time the keyboard comes or goes, the page scrolls by as much as the caret
// is under the bar's top edge, plus a little air.

/** Room between the caret and the bar, in CSS px. */
const AIR = 8;

export function useKeepCaretClear(editor: SlateEditor, bar: RefObject<HTMLElement | null>, on: boolean) {
  const selection = useEditorSelector((e) => (on ? e.selection : null), [on]);
  useEffect(() => {
    if (!on) return;
    const clear = () => {
      const top = bar.current?.getBoundingClientRect().top;
      const caret = caretRect(editor);
      // An empty bar (the text not focused) has no height: nothing to clear.
      if (top === undefined || !bar.current?.offsetHeight || !caret) return;
      const under = caret.bottom + AIR - top;
      // The page scrolls with the window, a row open over its database inside
      // its own panel (ui/Peek).
      if (under > 0) (scrollParent(bar.current) ?? window).scrollBy({ top: under });
    };
    // A frame later: the bar is drawn where it now goes (KeyboardBar moves it
    // on the same resize, after this hears it), and the browser's own scroll
    // is done. Measured at once, the bar was still at the old place.
    let frame = requestAnimationFrame(clear);
    const later = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(clear);
    };
    const vv = window.visualViewport;
    vv?.addEventListener('resize', later);
    return () => {
      cancelAnimationFrame(frame);
      vv?.removeEventListener('resize', later);
    };
  }, [editor, bar, on, selection]);
}
