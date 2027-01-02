import { NodeApi, PathApi, type Path, type TElement } from 'platejs';
import { createPlatePlugin } from 'platejs/react';

// Where a numbered list starts (#1704). The current editor, and a list read
// from Markdown, say it as `start` on the list's first item (server/
// list_numbers.go). Plate's list plugin does not know that field: it works
// each number out (`listStart`) from a `listRestart` or a `listRestartPolite`.
// So a converted list that started at 3 was shown from 1.
//
// Here `start` becomes one of those as the block is normalised, which the
// editor does to a document it opens and to a block that comes in from
// outside. The polite one, which typing "3. " gives too, lets the list go on
// counting once it joins the one above it. Plate does not heed it after a
// bullet, where it counts on from the numbers before that: there it takes
// `listRestart`.
//
// On an item that follows another one a `start` means nothing, as in the
// current editor, and goes: left there, it would take effect the day the item
// above is removed.

type Block = TElement & { indent?: number; listStyleType?: string; start?: unknown };

/** How deep a block is: a list counts from 1, any other block from 0. */
const depth = (b: Block) => (b.indent ?? 0) - (b.listStyleType ? 1 : 0);

const isNumbered = (b: Block) => b.listStyleType === 'decimal';

/** What comes before the item at its depth, over what is nested there: another
 *  item it goes on from, numbers with a bullet or a tick between, or neither. */
function before(siblings: readonly Block[], index: number): 'item' | 'numbers' | null {
  const own = depth(siblings[index]);
  let first = true;
  for (let i = index - 1; i >= 0; i--) {
    const b = siblings[i];
    if (depth(b) > own) continue;
    if (depth(b) < own || !b.listStyleType) return null;
    if (isNumbered(b)) return first ? 'item' : 'numbers';
    first = false;
  }
  return null;
}

export const ListStartPlugin = createPlatePlugin({ key: 'bnListStart' }).overrideEditor(({ editor, tf: { normalizeNode } }) => ({
  transforms: {
    normalizeNode(entry, options) {
      const [node, path] = entry as [Block, Path];
      if (path.length === 0 || !isNumbered(node) || node.start === undefined) return normalizeNode(entry, options);
      const parent = NodeApi.get(editor, PathApi.parent(path)) as { children: Block[] };
      const above = before(parent.children, path[path.length - 1]);
      editor.tf.withoutNormalizing(() => {
        editor.tf.unsetNodes('start', { at: path });
        if (above === 'item' || typeof node.start !== 'number' || node.start < 1) return;
        editor.tf.setNodes({ [above ? 'listRestart' : 'listRestartPolite']: node.start }, { at: path });
      });
    },
  },
}));
