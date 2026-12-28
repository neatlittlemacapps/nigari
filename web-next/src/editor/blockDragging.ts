import type { DragEvent as ReactDragEvent } from 'react';
import type { SlateEditor } from 'platejs';
import { dropTarget, staysPut, type Target } from '../../../web/src/dropTarget';
import { scrollParent, scrollSpeed } from '../../../web/src/dragScroll';
import { sidewaysDwell } from '../../../web/src/sidewaysDwell';
import { dropBlocks, pageItems } from './blockDrop';
import { currentDrag, setDrag } from './dragStore';

// A block dragged by its handle (spec 033, T062), as the browser drags: the
// grip is draggable, the browser draws a copy of the block under the pointer
// (mockup C4), and the editor answers dragover and drop while one of its
// blocks is on the move. What web/ decided for the same drag is kept
// (docs/decisions.md, 2026-11-20 to 2026-11-24):
//
// - The line and the drop come from one decision (dropTarget), and a drop
//   commits the target the line showed (#820): it is decided at the drop only
//   when no dragover came first.
// - A sideways drop (a new column, two blocks side by side) waits for a
//   0.4 s rest at its edge (sidewaysDwell), and is not offered under 480 px
//   of editor width, where columns stack.
// - Held near the top or bottom of the page, the page scrolls itself, on a
//   frame loop (dragScroll): the browser's own drag scrolling does nothing in
//   a page that scrolls inside a box.
// - A drop that changes nothing shows no line.
//
// The drag is told apart from text being dragged by the store: only a drag
// that started at a grip is this editor's. Slate's own drag handling (it
// moves the selected text) never sees one: the grip's dragstart stops there,
// and the editor's dragover and drop return handled (Editor.tsx).

/** What a drag of blocks carries. */
export const KIND = 'application/x-nigari-blocks';
/** Under this editor width columns stack (ui/ColumnRow's NARROW). */
const NARROW = 480;

const dwell = sidewaysDwell();
let editorOf: SlateEditor | null = null;
let pointer: { x: number; y: number } | null = null;
let frame = 0;
let recheck = 0;

const editorBox = (editor: SlateEditor) => {
  try {
    return editor.api.toDOMNode(editor) ?? null;
  } catch {
    return null;
  }
};

/** Where the blocks would land with the pointer at (x, y): the sideways
 *  spot once the pointer has rested at it, the ordinary line before. */
function decide(editor: SlateEditor, ids: readonly string[], x: number, y: number): Target | null {
  const items = pageItems(editor);
  const wide = (editorBox(editor)?.getBoundingClientRect().width ?? 0) >= NARROW;
  const plain = dropTarget(items, x, y, ids, { flatColumns: true });
  let target = plain;
  if (wide) {
    const side = dropTarget(items, x, y, ids, { sideways: true, flatColumns: true });
    const sideways = side && (side.kind === 'column' || side.kind === 'beside');
    const key = sideways ? JSON.stringify(side) : null;
    if (dwell.ready(key, performance.now())) target = side;
    else if (key) {
      // The browser repeats dragover as seldom as every 350 ms while the
      // pointer rests: ask again when the wait is over.
      clearTimeout(recheck);
      recheck = window.setTimeout(() => refresh(), dwell.left(performance.now()) + 10);
    }
  }
  return target && !staysPut(items, target, ids) ? target : null;
}

function refresh() {
  const drag = currentDrag();
  if (!drag || !editorOf || !pointer) return;
  setDrag({ ids: drag.ids, target: decide(editorOf, drag.ids, pointer.x, pointer.y) });
}

/** Scrolls the page while the pointer is held near its top or bottom. */
function scrollLoop() {
  frame = 0;
  if (!currentDrag() || !editorOf || !pointer) return;
  const root = editorBox(editorOf);
  const scroller = root && scrollParent(root);
  const view = scroller ? scroller.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
  const by = scrollSpeed(pointer.y, view.top, view.bottom);
  if (by !== 0) {
    if (scroller) scroller.scrollTop += by;
    else window.scrollBy(0, by);
    refresh();
  }
  frame = requestAnimationFrame(scrollLoop);
}

/** A grip's dragstart: these blocks are on the move, `el` is what the
 *  browser draws under the pointer. */
export function startBlockDrag(editor: SlateEditor, ids: readonly string[], e: ReactDragEvent, el: Element | null) {
  e.stopPropagation(); // Slate would put the selected text in the drag
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData(KIND, ids.join(' '));
  if (el) {
    const r = el.getBoundingClientRect();
    e.dataTransfer.setDragImage(el, Math.max(0, e.clientX - r.left), Math.max(0, e.clientY - r.top));
  }
  editorOf = editor;
  pointer = { x: e.clientX, y: e.clientY };
  dwell.reset();
  setDrag({ ids, target: null });
  if (!frame) frame = requestAnimationFrame(scrollLoop);
}

/** The editor's dragover: true when it was a block drag (handled). */
export function blockDragOver(editor: SlateEditor, e: ReactDragEvent): boolean {
  const drag = currentDrag();
  if (!drag || editorOf !== editor) return false;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  pointer = { x: e.clientX, y: e.clientY };
  const target = decide(editor, drag.ids, e.clientX, e.clientY);
  const was = drag.target;
  if (JSON.stringify(was) !== JSON.stringify(target)) setDrag({ ids: drag.ids, target });
  return true;
}

/** The editor's drop: moves the blocks to the line, as one undo. */
export function blockDrop(editor: SlateEditor, e: ReactDragEvent): boolean {
  const drag = currentDrag();
  if (!drag || editorOf !== editor) return false;
  e.preventDefault();
  const target = drag.target ?? decide(editor, drag.ids, e.clientX, e.clientY);
  endBlockDrag();
  if (target) dropBlocks(editor, drag.ids, target);
  return true;
}

/** The drag ended, dropped or not (Escape, outside the editor). */
export function endBlockDrag() {
  if (frame) cancelAnimationFrame(frame);
  frame = 0;
  clearTimeout(recheck);
  dwell.reset();
  pointer = null;
  editorOf = null;
  setDrag(null);
}
