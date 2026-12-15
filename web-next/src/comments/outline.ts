// The page's blocks a comment can hang on, in page order, each with its
// first line (spec 033 slice 6, mockup C2): the panel groups comments by
// block in this order and heads each group with the block's text. The
// blocks are those a handle stands for, which is where Comment in the block
// menu is: top-level blocks, and the blocks inside a layout's columns (the
// layout and its columns carry no text of their own).
//
// Pure, so scripts/check-editor.mjs tests it without a browser.

type Node = { id?: unknown; type?: unknown; text?: unknown; children?: unknown };

export type OutlineEntry = { id: string; text: string };

function text(n: Node): string {
  if (typeof n.text === 'string') return n.text;
  return Array.isArray(n.children) ? (n.children as Node[]).map(text).join('') : '';
}

export function outline(blocks: readonly unknown[]): OutlineEntry[] {
  const out: OutlineEntry[] = [];
  for (const b of blocks as Node[]) {
    if (b.type === 'column_group' && Array.isArray(b.children)) {
      for (const col of b.children as Node[]) {
        if (Array.isArray(col.children)) out.push(...outline(col.children));
      }
      continue;
    }
    if (typeof b.id === 'string') out.push({ id: b.id, text: text(b).trim() });
  }
  return out;
}

/** A comment's group, in page order: the page's own first (blockId ''),
 *  then the blocks in `order`, then comments on blocks no longer on the
 *  page, together at the end under blockId '?' (C2). Each list keeps the
 *  order it came in. The blocks in `always` get a group even with no
 *  comments: the one a person is about to comment on (C4), and those with
 *  a comment still being written. */
export function groupComments<C extends { blockId: string }>(comments: readonly C[], order: readonly OutlineEntry[], always: readonly string[] = []): { blockId: string; text: string | null; comments: C[] }[] {
  const byBlock = new Map<string, C[]>();
  for (const c of comments) {
    const list = byBlock.get(c.blockId) ?? [];
    list.push(c);
    byBlock.set(c.blockId, list);
  }
  const groups: { blockId: string; text: string | null; comments: C[] }[] = [];
  const page = byBlock.get('');
  if (page) groups.push({ blockId: '', text: null, comments: page });
  const known = new Set<string>();
  for (const b of order) {
    known.add(b.id);
    const list = byBlock.get(b.id);
    if (list || always.includes(b.id)) groups.push({ blockId: b.id, text: b.text, comments: list ?? [] });
  }
  const gone = [...byBlock].filter(([id]) => id !== '' && !known.has(id)).flatMap(([, list]) => list);
  if (gone.length) groups.push({ blockId: '?', text: null, comments: gone });
  return groups;
}
