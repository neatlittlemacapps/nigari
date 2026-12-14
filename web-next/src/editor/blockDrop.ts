import type { Path, SlateEditor, TElement } from 'platejs';
import { equalWidths, formatWidths, insertColumnWidths, parseWidths, removeColumnWidths } from '../../../web/src/columnWidths';
import type { Box, Item, Line, Target } from '../../../web/src/dropTarget';
import { newId } from './ids';
import { blocksById } from './blockOps';

// A block dragged by its handle (spec 033, T062; mockup C4): where it lands,
// and the change that puts it there.
//
// Where it lands is web/'s decision, reused as it is (web/src/dropTarget.ts,
// spec 021 and the decisions of 2026-11-20 to 2026-11-24): one target for
// the line and the drop, from the boxes of the blocks on the page; into the
// nearest column over a layout; at a column's edge a new column (up to
// four), at an ordinary block's edge the two side by side. This file reads
// the page into dropTarget's terms and carries a target out in Slate.
//
// web/'s terms, read for this editor's shape: a column holds its blocks side
// by side as siblings (web/'s BlockNote nested a column's blocks under its
// first, the "head"), so no line here is a head; a list is a paragraph with
// a listStyleType, not a list type, and is given web/'s list type so no
// layout is made beside it.

type Group = TElement & { widths?: string; count?: number };

const isGroup = (n: unknown): n is Group => (n as TElement | undefined)?.type === 'column_group';

/** dropTarget's list types: a block that is a list item reads as one. */
const lineType = (n: TElement) => (n.listStyleType ? 'bulletListItem' : (n.type as string));

/** The page's blocks and layouts in dropTarget's terms, from their boxes on
 *  the screen now. A block not drawn (a remote edit in between) is left out. */
export function pageItems(editor: SlateEditor): Item[] {
  const box = (n: TElement): Box | null => {
    try {
      const r = editor.api.toDOMNode(n)?.getBoundingClientRect();
      return r ? { left: r.left, right: r.right, top: r.top, bottom: r.bottom } : null;
    } catch {
      return null;
    }
  };
  const items: Item[] = [];
  for (const node of editor.children as TElement[]) {
    const id = node.id as string | undefined;
    const b = box(node);
    if (!id || !b) continue;
    if (!isGroup(node)) {
      items.push({ line: { id, box: b, path: [], type: lineType(node) } });
      continue;
    }
    const columns = (node.children as TElement[]).map((col, i) => {
      const colPath = [id, (col.id as string | undefined) ?? `${id}:${i}`];
      const lines: Line[] = [];
      for (const child of col.children as TElement[]) {
        const cb = box(child);
        if (typeof child.id === 'string' && cb) lines.push({ id: child.id, box: cb, path: colPath, type: lineType(child) });
      }
      return { box: box(col) ?? b, lines };
    });
    items.push({ layout: { id, box: b, columns, count: node.count } });
  }
  return items;
}

const pathOfId = (editor: SlateEditor, id: string): Path | null => {
  const entry = editor.api.node<TElement>({ at: [], match: (n) => (n as TElement).id === id, block: true });
  return entry ? entry[1] : null;
};

const widthsOf = (group: Group) => parseWidths(group.widths, group.children.length) ?? equalWidths(group.children.length);

/**
 * Moves the blocks to the target, in document order, as one change (one
 * undo). The blocks keep their ids, so their comments and links go with
 * them. Columns a drag empties close, their room going to their neighbours,
 * and a layout left with one column becomes its blocks again (spec 021: no
 * one-column layout is left behind). All or nothing: a target that is gone
 * by the drop changes nothing. True when it moved them.
 */
export function dropBlocks(editor: SlateEditor, ids: readonly string[], target: Target): boolean {
  const moving = blocksById(editor, ids)
    // Only the blocks a handle stands for: a block inside a dragged block
    // goes with it.
    .filter(([, p]) => p.length === 1 || isGroup(editor.children[p[0]]));
  if (moving.length === 0) return false;
  if (moving.some(([n]) => n.id === target.id)) return false;
  if (!pathOfId(editor, target.id)) return false;
  const nodes = moving.map(([n]) => n);
  // The layouts the blocks leave, to tidy once they are in place.
  const left = new Set(moving.filter(([, p]) => p.length === 3).map(([, p]) => editor.children[p[0]] as TElement));

  editor.tf.withoutNormalizing(() => {
    for (const [, p] of [...moving].reverse()) editor.tf.removeNodes({ at: p });
    // First the layouts the blocks left, as web/ does (columnMoves.ts): a
    // column moved to the other edge of its own layout then shares the room
    // it left, and a drop beside a layout that unwrapped lands beside the
    // blocks that took its place.
    let kept: number[] | undefined;
    const replaced = new Map<string, string[]>();
    for (const group of left) {
      const r = closeEmptied(editor, group.id as string, target.kind === 'column' && group.id === target.id);
      if (r.kept) kept = r.kept;
      if (r.replaced) replaced.set(group.id as string, r.replaced);
    }
    let id = target.id;
    const instead = replaced.get(id);
    if (instead?.length) id = target.kind === 'before' ? instead[0] : instead[instead.length - 1];
    const at = pathOfId(editor, id)!;
    switch (target.kind) {
      case 'before':
      case 'after': {
        const i = at[at.length - 1] + (target.kind === 'after' ? 1 : 0);
        editor.tf.insertNodes(nodes, { at: [...at.slice(0, -1), i] });
        break;
      }
      case 'column': {
        const group = editor.api.node<Group>(at)![0];
        const cols = group.children as TElement[];
        // Before the column the line named, by its first block; else last.
        let index = target.before ? cols.findIndex((c) => (c.children as TElement[]).some((b) => b.id === target.before)) : cols.length;
        if (index < 0) index = cols.length;
        const base = kept && kept.length === cols.length ? kept : widthsOf(group);
        const w = insertColumnWidths(base, index);
        editor.tf.insertNodes({ type: 'column', children: nodes } as TElement, { at: [...at, index] });
        editor.tf.setNodes({ widths: formatWidths(w), count: w.length }, { at });
        break;
      }
      case 'beside': {
        const beside = editor.api.node<TElement>(at)![0];
        const pair = target.edge === 'left' ? [nodes, [beside]] : [[beside], nodes];
        editor.tf.removeNodes({ at });
        editor.tf.insertNodes(
          { type: 'column_group', id: newId(), count: 2, widths: '', children: pair.map((children) => ({ type: 'column', children })) } as TElement,
          { at },
        );
        break;
      }
    }
  });
  return true;
}

/** Closes the layout's empty columns, their room going to their neighbours.
 *  A layout left with one column becomes its blocks again (their ids are
 *  returned), unless it is the one a new column is about to join (`keep`:
 *  its widths are returned instead). */
function closeEmptied(editor: SlateEditor, id: string, keep: boolean): { kept?: number[]; replaced?: string[] } {
  const at = pathOfId(editor, id);
  if (!at) return {};
  let group = editor.api.node<Group>(at)![0];
  let w = widthsOf(group);
  for (let i = group.children.length - 1; i >= 0; i--) {
    if ((group.children[i] as TElement).children.length > 0) continue;
    editor.tf.removeNodes({ at: [...at, i] });
    w = removeColumnWidths(w, i);
    group = editor.api.node<Group>(at)![0];
  }
  if (keep) return { kept: w };
  if (group.children.length >= 2) {
    editor.tf.setNodes({ widths: formatWidths(w), count: w.length }, { at });
    return {};
  }
  // One column, or none: its blocks take the layout's place.
  const blocks = group.children.flatMap((c) => (c as TElement).children as TElement[]);
  editor.tf.removeNodes({ at });
  if (blocks.length) editor.tf.insertNodes(blocks, { at });
  return { replaced: blocks.map((b) => b.id as string) };
}
