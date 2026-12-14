import type { Path, SlateEditor, TElement, TRange } from 'platejs';
import { handlePath } from './blockOps';

// Several blocks selected (spec 033, T061; mockup C3).
//
// A block selection is the text selection, read per block: when it reaches
// into more than one block, every block it touches is selected, and the
// block menu, ⌘D and ⌘⇧↑/↓ act on all of them. Dragging across blocks,
// Shift with the arrows and Shift-click all make such a selection already;
// the browser and Slate draw it, keep it through a remote edit and undo, and
// copy it.
//
// Turned down: a second selection of whole blocks beside the text's
// (Notion's own model, where the text selection turns into a block selection
// at a block's edge). It needs its own keys for every arrow and Shift-arrow,
// its own copy, cut and paste, and its own repair when a collaborator
// deletes a selected block, all for the same result the menu gets here.
//
// "A block" is the block a handle stands for (blockOps.handlePath): a list
// item's inner line or a table cell is part of its block, a block inside a
// column is a block of its own.

/** The handle blocks the range touches, in document order. A range that only
 *  touches a block's edge (triple-click ends at the next block's start) does
 *  not take that block. */
export function blocksInRange(editor: SlateEditor, range: TRange): string[] {
  const edges = editor.api.edges(range);
  if (!edges) return [];
  const [start, end] = edges;
  const ids: string[] = [];
  const seen = new Set<string>();
  let last: Path | null = null;
  for (const [, textPath] of editor.api.nodes({ at: range, match: (n) => editor.api.isText(n) })) {
    const own = handlePath(editor, textPath);
    if (last && own.length === last.length && own.every((x, i) => x === last![i])) continue;
    last = own;
    const node = editor.api.node<TElement>(own)?.[0];
    const id = node?.id;
    if (typeof id !== 'string' || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  if (ids.length < 2) return ids;
  // The edges: the end at the very start of a block, the start at the very
  // end of one.
  const endBlock = handlePath(editor, end.path);
  if (editor.api.isStart(end, endBlock)) ids.pop();
  const startBlock = handlePath(editor, start.path);
  if (ids.length > 1 && editor.api.isEnd(start, startBlock)) ids.shift();
  return ids;
}

// Every block draws its tint from this; computed once per selection, not
// once per block.
const cache = new WeakMap<object, { children: unknown; ids: string[] }>();

/** The selected blocks when the selection reaches into more than one block;
 *  empty otherwise (a caret, or text inside one block). */
export function selectedBlocks(editor: SlateEditor): string[] {
  const sel = editor.selection;
  if (!sel || editor.api.isCollapsed()) return [];
  const hit = cache.get(sel);
  if (hit && hit.children === editor.children) return hit.ids;
  const found = blocksInRange(editor, sel);
  const ids = found.length > 1 ? found : [];
  cache.set(sel, { children: editor.children, ids });
  return ids;
}
