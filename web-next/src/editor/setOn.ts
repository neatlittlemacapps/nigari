import type { TElement } from 'platejs';
import type { PlateEditor } from 'platejs/react';

/** Writes fields onto a block, if it is still in the document. Slate sets a
 *  write with no place on the blocks at the selection: a save into a block a
 *  collaborator had just removed landed on whichever block held the caret
 *  (review of slice 3). A write makes the block another object, so a second one
 *  before the next drawing holds the block as it was: found by its id then. */
export function setOn(editor: PlateEditor, element: TElement, fields: Record<string, unknown>) {
  const at = editor.api.findPath(element) ?? (element.id ? editor.api.node({ at: [], match: { id: element.id } })?.[1] : undefined);
  if (at) editor.tf.setNodes(fields, { at });
}
