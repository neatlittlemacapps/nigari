// Turn into (spec 033, T055, research R7): a block changes its type and keeps
// every field it has. A to-do turned into a bullet keeps `checked`, so turned
// back it is still ticked (the Notion test, SC-001); a heading's `level`, a
// callout's tone and emoji stay on the element through any text type. The
// Go way back reads only what the new type uses (blockshape.go, fromElement)
// and keeps the rest as props, so a field survives a save in between too.
//
// Pure, with no Plate import, so scripts/check-turn-into.mjs tests it without
// a browser. The editor applies the patch it returns (blocks.tsx, makeBlock).
//
// Only these text types turn into one another. Every other block would lose
// content as text (a table, columns, an image's file) and offers none. A code
// block is left out too: Plate keeps its text in one line element per line,
// so turning it into text or text into code splits or wraps the block, and
// its id, which comments and links point at, would not stay with the text.

export type TextKind = 'p' | 'h1' | 'h2' | 'h3' | 'bullets' | 'numbers' | 'todo' | 'toggle' | 'quote' | 'callout';

/** The kinds a block can turn into, in the slash menu's order. */
export const TEXT_KINDS: readonly TextKind[] = ['p', 'h1', 'h2', 'h3', 'bullets', 'numbers', 'todo', 'toggle', 'quote', 'callout'];

/** The element type each kind has. A list is a paragraph with a list style. */
const TYPE: Record<TextKind, string> = {
  p: 'p',
  h1: 'h1',
  h2: 'h2',
  h3: 'h3',
  bullets: 'p',
  numbers: 'p',
  todo: 'p',
  toggle: 'toggle',
  quote: 'blockquote',
  callout: 'callout',
};
const STYLE: Partial<Record<TextKind, string>> = { bullets: 'disc', numbers: 'decimal', todo: 'todo' };

export type Block = { type?: unknown; listStyleType?: unknown; indent?: unknown; [field: string]: unknown };

/** The change Turn into makes: fields to set, and fields to take off. `unset`
 *  only ever holds the list's own structure (its style, the number the list
 *  plugin works out, its nesting step), never a field of the block's data. */
export type Patch = { set: Record<string, unknown>; unset: string[] };

const isTextType = (type: unknown) => typeof type === 'string' && Object.values(TYPE).includes(type);
// Any text block with a list style is a list: the editor's list plugin is on
// headings, quotes and toggles too ("- " at the start of a heading), though
// a list made from the menu is always a paragraph.
const isList = (b: Block) => typeof b.listStyleType === 'string' && b.listStyleType !== '';
// A callout is drawn without the indent plugin (kit.ts), so it has no depth:
// an `indent` left on it would nest it on the server and not in the editor.
const UNINDENTED = new Set<TextKind>(['callout']);

/** Whether `b` already is a block of `kind`. A list style the menu does not
 *  name (lower-alpha, circle) is none of the three lists, so all are offered. */
export function isKind(b: Block, kind: TextKind): boolean {
  if (b.type !== TYPE[kind]) return false;
  const style = STYLE[kind];
  return style ? b.listStyleType === style : !isList(b);
}

/** The kinds `b` may turn into: every text kind but its own, or none when
 *  `b` is not a text block. */
export function turnTargets(b: Block): TextKind[] {
  if (!isTextType(b.type)) return [];
  return TEXT_KINDS.filter((k) => !isKind(b, k));
}

/** The patch that turns `b` into `kind`, or null when it may not (not a text
 *  block, or already that kind). */
export function turnInto(b: Block, kind: TextKind): Patch | null {
  if (!turnTargets(b).includes(kind)) return null;
  const set: Record<string, unknown> = {};
  const unset: string[] = [];
  // A heading's level is its type (h1-h3); a `level` the converter kept
  // stays as it is, like any other field.
  if (b.type !== TYPE[kind]) set.type = TYPE[kind];

  // A list counts its nesting from 1 (data-model.md, `indent`), any other
  // block from 0: a top-level paragraph has none. So the step is added on
  // the way into a list and taken off on the way out, and the block stays at
  // the same depth among its neighbours.
  const indent = typeof b.indent === 'number' && b.indent > 0 ? b.indent : 0;
  const style = STYLE[kind];
  if (style) {
    set.listStyleType = style;
    if (!isList(b)) set.indent = indent + 1;
  } else {
    if (isList(b)) unset.push('listStyleType', 'listStart');
    const depth = isList(b) ? indent - 1 : indent;
    if (UNINDENTED.has(kind)) {
      if ('indent' in b) unset.push('indent');
    } else if (depth > 0) {
      if (depth !== b.indent) set.indent = depth;
    } else if ('indent' in b) unset.push('indent');
  }
  return { set, unset };
}

/** `b` with the patch applied, as the editor's setNodes and unsetNodes leave
 *  it. For the check, and for anything that turns a block it holds as data. */
export function applyPatch(b: Block, p: Patch): Block {
  const out: Block = { ...b, ...p.set };
  for (const k of p.unset) delete out[k];
  return out;
}
