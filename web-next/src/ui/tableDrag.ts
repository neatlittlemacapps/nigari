import { scrollParent, scrollSpeed } from '../../../web/src/dragScroll';

// The gesture behind a table's drags (spec 035, T046 and T048): a press that
// moves five pixels becomes a drag, the table scrolls while it is held near an
// edge, Escape calls it off, and the click that ends it does not press what
// was dragged. What is dragged, and where it may land, is the table's.
//
// In a table the mouse's and a pen's alone: a finger that moves scrolls
// (FR-020), and the menus move a row or a column there. A caller that gives
// `held` lets a finger drag too, once it has held still (spec 036, R5): cards,
// not rows. A finger that moves sooner scrolls. Such a caller also calls
// letHold() on what is dragged, once, before any press.

const THRESHOLD = 5;
// web/'s board (boardDrag.ts): how long a finger holds, and how much it may
// wobble meanwhile before it counts as a swipe.
const HOLD_MS = 320;
const HOLD_SLOP = 10;

export type DragSteps = {
  /** The press became a drag. */
  start: () => void;
  /** Also while the table scrolls under a pointer that holds still. */
  move: (x: number, y: number) => void;
  /** Let go, or called off (Escape, the browser took the pointer). */
  end: (dropped: boolean) => void;
  /** Which way it scrolls. */
  axis: 'x' | 'y' | 'both';
  /** A finger has held long enough to drag (true), and is done (false): what
   *  it holds has to show it, as an iPhone does not buzz. */
  held?: (on: boolean) => void;
};

// A finger holds something, or drags it: its moves are not the page's.
let holding = false;

/** Lets a finger that holds something in `root` move it without scrolling. For
 *  an effect: Safari asks who may stop a scroll before the finger lands, so a
 *  listener added at the press comes too late. Returns the way to undo it. */
export function letHold(root: HTMLElement): () => void {
  const over = new AbortController();
  const stop = (e: Event) => {
    if (holding && e.cancelable) e.preventDefault();
  };
  root.addEventListener('touchmove', stop, { passive: false, signal: over.signal });
  // Android's long press asks for a menu, over the card just picked up.
  root.addEventListener(
    'contextmenu',
    (e) => {
      if (!holding) return;
      e.preventDefault();
      e.stopPropagation();
    },
    { capture: true, signal: over.signal },
  );
  return () => over.abort();
}

export function dragFrom(press: PointerEvent, root: HTMLElement, { start, move, end, axis, held: hold }: DragSteps): void {
  // A pen scrolls a tablet's page as a finger does, where a finger may drag.
  const finger = press.pointerType === 'touch' || (!!hold && press.pointerType === 'pen');
  if (press.button !== 0 || (finger && (!hold || !press.isPrimary))) return;
  const over = new AbortController();
  const on = <K extends keyof WindowEventMap>(type: K, run: (e: WindowEventMap[K]) => void) => window.addEventListener(type, run, { capture: true, signal: over.signal });
  let [x, y] = [press.clientX, press.clientY];
  let dragging = false;
  let ready = !finger;
  const another = (e: PointerEvent) => finger && e.pointerId !== press.pointerId; // a second finger
  const timer = finger
    ? setTimeout(() => {
        if (!root.isConnected) return finish(false);
        ready = holding = true;
        navigator.vibrate?.(12);
        hold!(true);
      }, HOLD_MS)
    : undefined;
  const finish = (dropped: boolean, held = false) => {
    over.abort();
    clearTimeout(timer);
    if (finger && ready) {
      holding = false;
      hold!(false);
    }
    // The click this release makes would open the row or the menu, also when a
    // finger lets go of what it held without moving it.
    if (!dragging && !(finger && ready)) return;
    const swallow = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
    };
    const rest = new AbortController();
    window.addEventListener('click', swallow, { capture: true, once: true, signal: rest.signal });
    // A finger's click comes a little after it is lifted.
    const soon = () => setTimeout(() => rest.abort(), finger ? 400 : 0);
    if (finger) window.addEventListener('pointerdown', () => rest.abort(), { capture: true, signal: rest.signal });
    if (!held) soon();
    else {
      // Escape: the button is still down, and the click comes when it is let go.
      window.addEventListener('pointerup', soon, { capture: true, once: true, signal: rest.signal });
      window.addEventListener('pointerdown', () => rest.abort(), { capture: true, signal: rest.signal });
    }
    if (dragging) end(dropped && root.isConnected);
  };
  const scroll = () => {
    if (over.signal.aborted) return;
    if (!root.isConnected) return finish(false);
    // Sideways the table scrolls in its own box, up and down with the page.
    const page = document.scrollingElement;
    let scrolled = false;
    if (axis !== 'y' && root.parentElement) {
      const box = root.parentElement;
      const r = box.getBoundingClientRect();
      const before = box.scrollLeft;
      const by = scrollSpeed(x, Math.max(r.left, 0), Math.min(r.right, window.innerWidth));
      if (by) box.scrollLeft += by;
      scrolled = box.scrollLeft !== before;
    }
    const box = axis === 'x' ? null : (scrollParent(root) ?? page);
    if (box) {
      const r = box === page ? { top: 0, bottom: window.innerHeight } : box.getBoundingClientRect();
      const before = box.scrollTop;
      const by = scrollSpeed(y, r.top, r.bottom);
      if (by) box.scrollTop += by;
      scrolled ||= box.scrollTop !== before;
    }
    if (scrolled) move(x, y);
    requestAnimationFrame(scroll);
  };
  on('pointermove', (e) => {
    if (another(e)) return;
    [x, y] = [e.clientX, e.clientY];
    if (!dragging) {
      const far = Math.hypot(x - press.clientX, y - press.clientY);
      if (!ready) return far > HOLD_SLOP ? finish(false) : undefined;
      if (far < THRESHOLD) return;
      dragging = true;
      start();
      requestAnimationFrame(scroll);
    }
    move(x, y);
  });
  on('pointerup', (e) => another(e) || finish(true));
  on('pointercancel', (e) => another(e) || finish(false));
  // A held button is no text selection, nor the browser's drag of a link.
  on('selectstart' as keyof WindowEventMap, (e) => e.preventDefault());
  on('dragstart', (e) => e.preventDefault());
  on('keydown', (e) => {
    if (!dragging || e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    finish(false, true);
  });
}
