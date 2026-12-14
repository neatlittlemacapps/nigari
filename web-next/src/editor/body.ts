import type { Value } from 'platejs';

// A page's stored body as the new editor reads and writes it (spec 033,
// data-model.md): {"format":"plate","blocks":[…]} on a converted instance.
// A JSON array is BlockNote's shape, which this editor does not open: the
// page screen says to convert the instance instead (T036). Anything else
// (nothing stored yet, an unreadable body) is an empty page, as the server
// reads it.
//
// Kept apart from the editor so scripts/check-editor.mjs can test it without
// a browser.

export type Body = { shape: 'plate'; blocks: Value } | { shape: 'blocknote' } | { shape: 'empty' };

export function readBody(content: unknown): Body {
  if (Array.isArray(content)) return content.length === 0 ? { shape: 'empty' } : { shape: 'blocknote' };
  if (content && typeof content === 'object') {
    const c = content as { format?: unknown; blocks?: unknown };
    if (c.format === 'plate' && Array.isArray(c.blocks)) {
      return c.blocks.length === 0 ? { shape: 'empty' } : { shape: 'plate', blocks: c.blocks as Value };
    }
  }
  return { shape: 'empty' };
}

/** What the autosave sends. */
export function writeBody(blocks: Value): { format: 'plate'; blocks: Value } {
  return { format: 'plate', blocks };
}

type Node = { text?: unknown; children?: unknown; type?: unknown };

/** True for what a failed seed leaves: no blocks, or one paragraph with no
 *  text. The autosave never stores that over a page that had content (web/'s
 *  guard against a failed seed wiping a page, with web/'s own rule). It was
 *  broader at first (any number of empty paragraphs and list items), and
 *  then a page a person had emptied on purpose was never saved: the review
 *  of slice 2 found it. */
export function isEffectivelyEmpty(blocks: Value): boolean {
  if (!Array.isArray(blocks) || blocks.length === 0) return true;
  if (blocks.length > 1) return false;
  const b = blocks[0] as Node;
  if (b.type !== 'p' || !Array.isArray(b.children)) return false;
  // A list, to-do or indent field is something a person chose.
  if (Object.keys(b).some((k) => k !== 'type' && k !== 'id' && k !== 'children')) return false;
  return (b.children as Node[]).every((c) => c.text === '' && Object.keys(c).length === 1);
}

/** Whether the autosave may store these blocks. Never an empty copy over a
 *  page that had content (a failed seed), unless the shared document had put
 *  content in the editor first (`shown`): then a person emptied the page,
 *  and the empty page is stored. Without that exception such a page kept
 *  its old blocks in the store and got them back on a reload (#1382). */
export function mayStore(blocks: Value, hadContent: boolean, shown: boolean): boolean {
  return !hadContent || shown || !isEffectivelyEmpty(blocks);
}
