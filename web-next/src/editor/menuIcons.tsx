import type { ReactElement } from 'react';
import * as I from './icons';
import { NewDatabaseIcon, NewPageIcon, TemplateIcon } from '../shell/icons';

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
  moveToWorkspace: I.MoveToWorkspaceIcon,
  saveAsTemplate: TemplateIcon,
  // A template's (actions/template.ts): editing it is `edit`, Move to trash
  // `delete`.
  removeTemplateFlag: I.NoTemplateIcon,
  // In its own menu (spec 037).
  description: I.DescriptionIcon,
  toComments: I.ToCommentsIcon,
  versionHistory: I.HistoryIcon,
  visibility: I.LockIcon,
  shareToWeb: I.ShareIcon,
  fullWidth: I.FullWidthIcon,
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
  rowPageVisibility: I.RowPageIcon,
  moveLeft: I.MoveLeftIcon,
  moveRight: I.MoveRightIcon,
  // A database's rows (actions/row.ts): Rename is `edit`, Add to favourites
  // `favourite`, Move to trash `delete`.
  open: I.OpenIcon,
  openIn: I.OpenInIcon,
  openInFullPage: I.FullPageIcon,
  openInSidePeek: I.SidePeekIcon,
  openInCenterPeek: I.CenterPeekIcon,
  addRowBelow: I.RowBelowIcon,
  addSubItem: I.SubItemIcon,
  moveRow: I.MoveRowIcon,
  moveToColumn: I.MoveToColumnIcon,
  moveToLane: I.MoveToLaneIcon,
  moveToDate: I.MoveToDateIcon,
  changeEnds: I.ChangeEndsIcon,
  // Its views (actions/view.ts): Rename is `edit`, Remove is `delete`.
  viewLayout: I.ViewLayoutIcon,
  propertyVisibility: I.ShowIcon,
  openRowsIn: I.OpenRowsInIcon,
  cardImage: I.CardImageIcon,
  dateProperty: I.DatePropertyIcon,
  startDate: I.StartDateIcon,
  endDate: I.EndDateIcon,
  quickFilters: I.QuickFiltersIcon,
  subItems: I.SubItemsIcon,
  lockViews: I.LockViewsIcon,
  unlockViews: I.UnlockViewsIcon,
  addView: I.NewViewIcon,
  viewSettings: I.ViewSettingsIcon,
  chartSettings: I.ChartSettingsIcon,
  saveChart: I.SaveChartIcon,
  chartTable: I.ChartTableIcon,
  restore: I.RestoreIcon,
  deleteForever: I.DeleteForeverIcon,
} as const satisfies Record<string, () => ReactElement>;

export type MenuFunction = keyof typeof MENU_ICONS;

/** The icon of a menu item's function. */
export function MenuIcon({ fn }: { fn: MenuFunction }) {
  const Icon = MENU_ICONS[fn];
  return <Icon />;
}
