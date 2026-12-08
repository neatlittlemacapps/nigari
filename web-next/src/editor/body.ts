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

/** True when the editor holds nothing a person typed: no text anywhere and
 *  no block that is something without text (a divider, an image, a table).
 *  The autosave never stores such a document over a page that had content
 *  (web/'s guard against a failed seed wiping a page). */
export function isEffectivelyEmpty(blocks: Value): boolean {
  const walk = (nodes: unknown): boolean => {
    if (!Array.isArray(nodes)) return true;
    for (const n of nodes as Node[]) {
      if (typeof n.text === 'string') {
        if (n.text.trim() !== '') return false;
        continue;
      }
      if (n.type !== undefined && n.type !== 'p') return false;
      if (!walk(n.children)) return false;
    }
    return true;
  };
  return walk(blocks);
}
