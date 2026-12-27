import { scrollParent, scrollSpeed } from '../../../web/src/dragScroll';

// The gesture behind a table's drags (spec 035, T046 and T048): a press that
// moves five pixels becomes a drag, the table scrolls while it is held near an
// edge, Escape calls it off, and the click that ends it does not press what
// was dragged. What is dragged, and where it may land, is the table's.
//
// The mouse's and a pen's alone: a finger that moves scrolls (FR-020), and the
// menus move a row or a column there.

const THRESHOLD = 5;

export type DragSteps = {
  /** The press became a drag. */
  start: () => void;
  /** Also while the table scrolls under a pointer that holds still. */
  move: (x: number, y: number) => void;
  /** Let go, or called off (Escape, the browser took the pointer). */
  end: (dropped: boolean) => void;
  /** Which way it scrolls. */
  axis: 'x' | 'y';
};

export function dragFrom(press: PointerEvent, root: HTMLElement, { start, move, end, axis }: DragSteps): void {
  if (press.button !== 0 || press.pointerType === 'touch') return;
  const over = new AbortController();
  const on = <K extends keyof WindowEventMap>(type: K, run: (e: WindowEventMap[K]) => void) => window.addEventListener(type, run, { capture: true, signal: over.signal });
  let [x, y] = [press.clientX, press.clientY];
  let dragging = false;
  const finish = (dropped: boolean, held = false) => {
    over.abort();
    if (!dragging) return;
    // The click this release makes would open the row or the menu.
    const swallow = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
    };
    const rest = new AbortController();
    window.addEventListener('click', swallow, { capture: true, once: true, signal: rest.signal });
    const soon = () => setTimeout(() => rest.abort(), 0);
    if (!held) soon();
    else {
      // Escape: the button is still down, and the click comes when it is let go.
      window.addEventListener('pointerup', soon, { capture: true, once: true, signal: rest.signal });
      window.addEventListener('pointerdown', () => rest.abort(), { capture: true, signal: rest.signal });
    }
    end(dropped && root.isConnected);
  };
  const scroll = () => {
    if (over.signal.aborted) return;
    if (!root.isConnected) return finish(false);
    // Sideways the table scrolls in its own box, up and down with the page.
    const page = document.scrollingElement;
    const box = axis === 'x' ? root.parentElement : (scrollParent(root) ?? page);
    if (box) {
      const r = box === page ? { left: 0, right: window.innerWidth, top: 0, bottom: window.innerHeight } : box.getBoundingClientRect();
      const by = axis === 'x' ? scrollSpeed(x, r.left, r.right) : scrollSpeed(y, r.top, r.bottom);
      const before = [box.scrollLeft, box.scrollTop];
      if (by && axis === 'x') box.scrollLeft += by;
      else if (by) box.scrollTop += by;
      if (box.scrollLeft !== before[0] || box.scrollTop !== before[1]) move(x, y);
    }
    requestAnimationFrame(scroll);
  };
  on('pointermove', (e) => {
    [x, y] = [e.clientX, e.clientY];
    if (!dragging) {
      if (Math.hypot(x - press.clientX, y - press.clientY) < THRESHOLD) return;
      dragging = true;
      start();
      requestAnimationFrame(scroll);
    }
    move(x, y);
  });
  on('pointerup', () => finish(true));
  on('pointercancel', () => finish(false));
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
