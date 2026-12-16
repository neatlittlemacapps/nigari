// The moves of the selection keys that slate-react leaves to the browser,
// done in code by selectionNow.ts so a render cannot undo them (#1406). Kept
// apart from React and Plate so scripts/check-key-move.mjs can test it.

/** Apple keyboards: Cmd+arrow to a line's edge, Option+arrow by word. */
export const APPLE = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

type Move = [alter: 'move' | 'extend', direction: 'left' | 'right' | 'backward' | 'forward', granularity: string];

/** The move a key makes that Slate leaves to the browser, or null. */
export function keyMove(e: Pick<KeyboardEvent, 'key' | 'shiftKey' | 'ctrlKey' | 'altKey' | 'metaKey'>, apple: boolean): Move | null {
  const alter = e.shiftKey ? 'extend' : 'move';
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    const direction = e.key === 'ArrowLeft' ? 'left' : 'right';
    const mods = [e.ctrlKey, e.altKey, e.metaKey].filter(Boolean).length;
    if (mods > 1) return null;
    // Without Shift, a character or word move is Slate's own.
    if (apple && e.metaKey) return [alter, direction, 'lineboundary'];
    if (!e.shiftKey) return null;
    if (mods === 0) return ['extend', direction, 'character'];
    if (apple ? e.altKey : e.ctrlKey) return ['extend', direction, 'word'];
    return null;
  }
  if ((e.key === 'Home' || e.key === 'End') && !apple && !e.altKey && !e.metaKey) {
    return [alter, e.key === 'Home' ? 'backward' : 'forward', e.ctrlKey ? 'documentboundary' : 'lineboundary'];
  }
  return null;
}
