import type { TElement } from 'platejs';
import type { PlateEditor } from 'platejs/react';

/** Writes fields onto a block, if it is still in the document. Slate sets a
 *  write with no place on the blocks at the selection: a save into a block a
 *  collaborator had just removed landed on whichever block held the caret
 *  (review of slice 3). */
export function setOn(editor: PlateEditor, element: TElement, fields: Record<string, unknown>) {
  const at = editor.api.findPath(element);
  if (at) editor.tf.setNodes(fields, { at });
}
