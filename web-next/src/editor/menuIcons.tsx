import type { ReactElement } from 'react';
import * as I from './icons';

// One icon per function in the new editor's menus (web/'s rule, spec 010):
// a menu item names its function, and the icon comes from this table, so one
// function cannot show two icons and two functions cannot share one.
// check-editor.mjs draws every icon in icons.tsx and fails when two draw the
// same, and when a block action (actions/block.ts) has no icon here.
//
// The block menu's functions (spec 033, T059) and a comment's (slice 6); the slash
// menu still names its icons per block in blocks.tsx, each drawn once.

export const MENU_ICONS = {
  addBlock: I.Plus,
  blockMenu: I.GripIcon,
  turnInto: I.TurnIntoIcon,
  duplicate: I.DuplicateIcon,
  copyLink: I.CopyLinkIcon,
  comment: I.CommentIcon,
  moveUp: I.MoveUpIcon,
  moveDown: I.MoveDownIcon,
  delete: I.DeleteIcon,
  react: I.ReactIcon,
  resolve: I.ResolveIcon,
  reopen: I.ReopenIcon,
  edit: I.EditIcon,
} as const satisfies Record<string, () => ReactElement>;

export type MenuFunction = keyof typeof MENU_ICONS;

/** The icon of a menu item's function. */
export function MenuIcon({ fn }: { fn: MenuFunction }) {
  const Icon = MENU_ICONS[fn];
  return <Icon />;
}
