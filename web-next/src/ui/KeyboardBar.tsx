import { forwardRef, useEffect, useState, type ReactNode } from 'react';
import { keyboardInset } from './keyboardInset';

// A band held at the bottom of the screen and above the on-screen keyboard
// (#1357, owner's C3 for the editor's phone toolbar). It was `sticky bottom-0`
// under the text: on a page shorter than the screen it sat mid-screen, under
// the last line, and on iOS Safari a bar at the bottom of the layout viewport
// is behind the keyboard, which shrinks only the visual viewport.
//
// So the bar is fixed to the bottom and lifted by the keyboard's height,
// read from window.visualViewport and read again whenever it resizes or
// scrolls (keyboardInset.ts). `interactive-widget` and
// env(keyboard-inset-height) would do it in CSS, but only Chrome has them.
//
// That height is the second style in src/ui/ (owner, 2026-12-10, after
// ColumnRow's): `bottom`, and nothing else. It is a measurement of the
// device, not a look, so no token can hold it; check-ui allows it here only.
//
// A spacer in the flow of the page has the bar's box (its padding, border
// and a finger button's height) so the text's last line can scroll clear of
// the bar without anything being measured; it is there while the bar is
// empty too (an editable page on a phone, the text not focused), a band of
// blank page at the end. The bar has the raised surface behind whatever it
// holds (the toolbar, or the link form in its place).
//
// Fixed means against the screen only while no ancestor makes a containing
// block (a transform, a filter, `contain`): the catalogue uses that to keep
// it in its section, and a page must not put the editor under one.
//
// The ref is the bar, for whoever keeps the caret clear of it (the editor's
// keepCaretClear). Owns its look: no className or style from where it is
// used.

export type KeyboardBarProps = {
  /** The bar's content: a Toolbar with surface="bar". */
  children: ReactNode;
};

export const KeyboardBar = forwardRef<HTMLDivElement, KeyboardBarProps>(function KeyboardBar({ children }, ref) {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    // The layout viewport's height from the root element, not innerHeight:
    // iOS Safari reports innerHeight as the visual viewport's while zoomed
    // in, and the bar then dropped to the layout's bottom (review).
    const update = () => setInset(keyboardInset(document.documentElement.clientHeight, vv.height, vv.offsetTop));
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, []);
  return (
    <>
      <div aria-hidden="true" className="py-100 border-t-(length:--border-width-hairline) border-transparent">
        <div className="h-button-height-finger" />
      </div>
      <div ref={ref} className="fixed inset-x-0 z-(--layer-sticky) bg-surface-raised" style={{ bottom: inset }}>
        {children}
      </div>
    </>
  );
});
