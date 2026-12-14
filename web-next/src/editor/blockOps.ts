import type { SlateEditor, TElement, TNode, Path } from 'platejs';
import { newId } from './ids';
import { TEXT_KINDS, turnInto, turnTargets, type TextKind } from './turnInto';

// What the block menu's actions do (spec 033, T060), on blocks named by id.
// Each runs its changes in one go, so one undo takes the whole action back,
// for one block or several (spec US3, acceptance 2): the history groups the
// operations of one synchronous change.
//
// Blocks are taken in document order, whatever order they were selected in,
// so "several" acts on them as they stand on the page.

type Entry = [TElement, Path];

/** The blocks with these ids, in document order. Ids that are gone (someone
 *  else deleted the block meanwhile) are skipped. */
export function blocksById(editor: SlateEditor, ids: readonly string[]): Entry[] {
  const want = new Set(ids);
  const found: Entry[] = [];
  for (const [node, path] of editor.api.nodes<TElement>({ at: [], match: (n) => editor.api.isBlock(n) && want.has((n as TElement).id as string) })) {
    found.push([node, path]);
  }
  return found;
}

/** The kinds the menu offers for these blocks: those at least one of them
 *  can become. A kind no block can become is not offered. */
export function turnChoices(blocks: readonly TElement[]): TextKind[] {
  return TEXT_KINDS.filter((k) => blocks.some((b) => turnTargets(b).includes(k)));
}

/** Turns every block that can into `kind`; one that already is, or holds no
 *  text, stays as it is (turnInto.ts keeps every field). */
export function turnBlocks(editor: SlateEditor, ids: readonly string[], kind: TextKind) {
  editor.tf.withoutNormalizing(() => {
    for (const [node, path] of blocksById(editor, ids)) {
      const patch = turnInto(node, kind);
      if (!patch) continue;
      if (patch.unset.length) editor.tf.unsetNodes(patch.unset, { at: path });
      editor.tf.setNodes(patch.set, { at: path });
    }
  });
}

/** A copy of a block with a new id on it and on every block inside it: an id
 *  is what comments, links and embeds point at, so a copy must not take its
 *  original's. */
export function withNewIds<T extends TNode>(node: T): T {
  const copy = { ...node } as Record<string, unknown>;
  if (typeof copy.id === 'string') copy.id = newId();
  if (Array.isArray(copy.children)) copy.children = (copy.children as TNode[]).map(withNewIds);
  return copy as T;
}

/** Puts a copy of the blocks after the last of them, in their order, and
 *  returns the copies' ids. */
export function duplicateBlocks(editor: SlateEditor, ids: readonly string[]): string[] {
  const blocks = blocksById(editor, ids);
  if (blocks.length === 0) return [];
  const copies = blocks.map(([n]) => withNewIds(n));
  const last = blocks[blocks.length - 1][1];
  const at = [...last.slice(0, -1), last[last.length - 1] + 1];
  editor.tf.insertNodes(copies, { at });
  return copies.map((c) => c.id as string);
}

/** Whether the blocks can move one step that way: all among the same
 *  siblings, side by side, and not already at that end. */
export function canMove(editor: SlateEditor, ids: readonly string[], dir: -1 | 1): boolean {
  const blocks = blocksById(editor, ids);
  if (blocks.length === 0) return false;
  const parent = blocks[0][1].slice(0, -1);
  const at = blocks.map(([, p]) => p[p.length - 1]);
  const sameParent = blocks.every(([, p]) => p.length === parent.length + 1 && p.slice(0, -1).every((x, i) => x === parent[i]));
  const together = at.every((x, i) => i === 0 || x === at[i - 1] + 1);
  if (!sameParent || !together) return false;
  if (dir < 0) return at[0] > 0;
  const siblings = parent.length === 0 ? editor.children.length : (editor.api.node<TElement>(parent)?.[0].children.length ?? 0);
  return at[at.length - 1] < siblings - 1;
}

/** Moves the blocks one step up or down, past the block beside them. */
export function moveBlocks(editor: SlateEditor, ids: readonly string[], dir: -1 | 1) {
  if (!canMove(editor, ids, dir)) return;
  const blocks = blocksById(editor, ids);
  const first = blocks[0][1];
  const last = blocks[blocks.length - 1][1];
  // The neighbour jumps over the run: one move whatever its length.
  const parent = first.slice(0, -1);
  if (dir < 0) {
    const above = [...parent, first[first.length - 1] - 1];
    editor.tf.moveNodes({ at: above, to: last });
  } else {
    const below = [...parent, last[last.length - 1] + 1];
    editor.tf.moveNodes({ at: below, to: first });
  }
}

/** Deletes the blocks. A page never ends up with no block: an empty one is
 *  left where the text was, as deleting the last character does. */
export function deleteBlocks(editor: SlateEditor, ids: readonly string[]) {
  const blocks = blocksById(editor, ids);
  editor.tf.withoutNormalizing(() => {
    for (const [, path] of [...blocks].reverse()) editor.tf.removeNodes({ at: path });
    if (editor.children.length === 0) editor.tf.insertNodes({ type: 'p', id: newId(), children: [{ text: '' }] }, { at: [0] });
  });
}

/** The address of a block: the page's own, with the block's id after #. */
export function blockLink(id: string, location: { origin: string; pathname: string; search: string } = window.location): string {
  return `${location.origin}${location.pathname}${location.search}#${encodeURIComponent(id)}`;
}

/** The block a handle stands for at `path`: the top-level block, or the
 *  block inside a column (a column row's blocks each have their own). */
export function handlePath(editor: { api: { node: (p: number[]) => unknown } }, path: number[]): number[] {
  const top = editor.api.node([path[0]]) as [TElement] | undefined;
  if (top?.[0].type === 'column_group' && path.length >= 3) return path.slice(0, 3);
  return path.slice(0, 1);
}
