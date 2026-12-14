import type { MenuFunction } from '../editor/menuIcons';

// Everything a person can do to a block from its menu, listed once (spec 033,
// T059; the Content actions row in .specify/memory/surfaces.md, as
// web/src/actions/rowActions.ts does for a database row).
//
// Why a list: there are two menus, the one for a block and the one for
// several selected blocks, and the handle, ⌘/ and the phone's bar all open
// them. Drawn from one list, they cannot drift apart: an action added here
// shows in both, unless it is for one block alone.
//
// The order is the owner's (mockup approved 2026-12-10, C2 and C3): change
// it, point at it, move it, delete it, set apart at the end. The mockup drew
// the first four as one group; the Content actions rule (a group of more
// than 3 earns a submenu) parts them in two behind a separator instead.
// web/'s block menu had a Colour item: the spec does not carry it, and the
// owner left it out (C2).

export type BlockAction = {
  id: 'turnInto' | 'duplicate' | 'copyLink' | 'comment' | 'moveUp' | 'moveDown' | 'delete';
  fn: MenuFunction;
  group: 'edit' | 'share' | 'move' | 'danger';
  /** Means something for one block only: a link points at one block, a
   *  comment hangs on one. Left out of the menu for several (C3). */
  oneOnly?: true;
  /** A choice among values (the kinds a block can become): a submenu on a
   *  pointer, a second sheet on a phone. */
  choice?: true;
  /** The chord that does it from the keyboard (mod is ⌘ on a Mac, Ctrl
   *  elsewhere). The menu shows it beside the label. */
  keys?: string;
};

export const BLOCK_ACTIONS: readonly BlockAction[] = [
  { id: 'turnInto', fn: 'turnInto', group: 'edit', choice: true },
  { id: 'duplicate', fn: 'duplicate', group: 'edit', keys: 'mod+d' },
  { id: 'copyLink', fn: 'copyLink', group: 'share', oneOnly: true },
  // Opens the page's comments on the block; there until slice 6 brings them,
  // and left out at that moment by the menu, which has no handler yet.
  { id: 'comment', fn: 'comment', group: 'share', oneOnly: true },
  { id: 'moveUp', fn: 'moveUp', group: 'move', keys: 'mod+shift+ArrowUp' },
  { id: 'moveDown', fn: 'moveDown', group: 'move', keys: 'mod+shift+ArrowDown' },
  // No chord: in the text Delete takes a letter, and a selection across
  // blocks is text a person may delete or replace (selection.ts).
  { id: 'delete', fn: 'delete', group: 'danger' },
];

/** The menu for `count` selected blocks, in groups: a separator goes
 *  between groups, and a group with nothing in it is dropped, so a menu
 *  never starts, ends or doubles up on a separator. */
export function blockMenuSections(count: number): BlockAction[][] {
  if (count < 1) return [];
  const fits = BLOCK_ACTIONS.filter((a) => count === 1 || !a.oneOnly);
  const groups: BlockAction['group'][] = ['edit', 'share', 'move', 'danger'];
  return groups.map((g) => fits.filter((a) => a.group === g)).filter((s) => s.length > 0);
}
