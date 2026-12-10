// How far above the bottom of the layout viewport the on-screen keyboard
// reaches (#1357), for KeyboardBar. A `fixed bottom-0` bar is placed against
// the layout viewport; on iOS Safari the keyboard only shrinks the visual
// viewport, so the bar ended up behind the keyboard. The gap between the two
// viewports' bottoms is the keyboard (plus any part of the page scrolled out
// of the visual viewport), and the bar is lifted by it.
//
// Pure, so web-next/scripts/check-editor.mjs tests it without a browser.

/** The keyboard's height in px: `layoutHeight` is window.innerHeight, the
 *  rest is window.visualViewport's. Never below 0; rounded, so a fractional
 *  zoom does not move the bar by a pixel on every scroll. */
export function keyboardInset(layoutHeight: number, visualHeight: number, visualTop: number): number {
  return Math.max(0, Math.round(layoutHeight - (visualHeight + visualTop)));
}
