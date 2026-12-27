import type { ReactElement } from 'react';
import * as I from './icons';
import { NewDatabaseIcon, NewPageIcon } from '../shell/icons';

// One icon per function in the new editor's menus (web/'s rule, spec 010):
// a menu item names its function, and the icon comes from this table, so one
// function cannot show two icons and two functions cannot share one.
// check-editor.mjs draws every icon in icons.tsx and fails when two draw the
// same, and when a block action (actions/block.ts) has no icon here.
//
// The block menu's functions (spec 033, T059), a comment's (slice 6) and a
// page's (spec 034); the slash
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
  // A page's, in the sidebar (spec 034, actions/page.ts): Rename is `edit`,
  // Move to trash is `delete`.
  addInside: NewPageIcon,
  newDatabase: NewDatabaseIcon,
  favourite: I.StarIcon,
  openInNewTab: I.OpenInNewTabIcon,
  moveToTop: I.MoveToTopIcon,
  // A database's groups (spec 035, actions/group.ts).
  groupBy: I.GroupIcon,
  period: I.PeriodIcon,
  hideInView: I.HideIcon,
  hiddenGroups: I.HiddenGroupsIcon,
  collapseAll: I.CollapseAllIcon,
  expandAll: I.ExpandAllIcon,
  ungroup: I.UngroupIcon,
  // A database's properties (actions/property.ts): Rename is `edit`.
  editProperty: I.PropertiesIcon,
  calculate: I.CalculateIcon,
  rowPageVisibility: I.ShowIcon,
  restore: I.RestoreIcon,
  deleteForever: I.DeleteForeverIcon,
} as const satisfies Record<string, () => ReactElement>;

export type MenuFunction = keyof typeof MENU_ICONS;

/** The icon of a menu item's function. */
export function MenuIcon({ fn }: { fn: MenuFunction }) {
  const Icon = MENU_ICONS[fn];
  return <Icon />;
}
