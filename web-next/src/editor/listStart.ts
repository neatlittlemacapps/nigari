import { NodeApi, PathApi, type Path, type TElement } from 'platejs';
import { createPlatePlugin } from 'platejs/react';

// Where a numbered list starts (#1704). The current editor, and a list read
// from Markdown, say it as `start` on the list's first item (server/
// list_numbers.go). Plate's list plugin does not know that field: it works
// each number out (`listStart`) and begins anew only at a `listRestart`. So a
// converted list that started at 3 was shown from 1.
//
// Here `start` becomes `listRestart` as the block is normalised, which the
// editor does to a document it opens and to a block that comes in from
// outside. On an item that follows another one it means nothing, as in the
// current editor, and goes: left there, it would take effect the day the item
// above is removed.

type Block = TElement & { indent?: number; listStyleType?: string; start?: unknown };

/** How deep a block is: a list counts from 1, any other block from 0. */
const depth = (b: Block) => (b.indent ?? 0) - (b.listStyleType ? 1 : 0);

const isNumbered = (b: Block) => b.listStyleType === 'decimal';

/** Whether the item goes on from another: the block before it at its depth,
 *  over what is nested in that one, is a numbered item too. */
function goesOn(siblings: readonly Block[], index: number): boolean {
  const own = depth(siblings[index]);
  for (let i = index - 1; i >= 0; i--) {
    const d = depth(siblings[i]);
    if (d <= own) return d === own && isNumbered(siblings[i]);
  }
  return false;
}

export const ListStartPlugin = createPlatePlugin({ key: 'bnListStart' }).overrideEditor(({ editor, tf: { normalizeNode } }) => ({
  transforms: {
    normalizeNode(entry, options) {
      const [node, path] = entry as [Block, Path];
      if (path.length === 0 || !isNumbered(node) || node.start === undefined) return normalizeNode(entry, options);
      const parent = NodeApi.get(editor, PathApi.parent(path)) as { children: Block[] };
      const at = typeof node.start === 'number' && node.start >= 1 && !goesOn(parent.children, path[path.length - 1]);
      editor.tf.withoutNormalizing(() => {
        editor.tf.unsetNodes('start', { at: path });
        if (at) editor.tf.setNodes({ listRestart: node.start }, { at: path });
      });
    },
  },
}));
