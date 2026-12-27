import type { MenuFunction } from '../editor/menuIcons';

// Everything a person can do to a database's row from the table, listed once
// (spec 035, T016 and T047; the Content actions row in
// .specify/memory/surfaces.md), as actions/page.ts does for a page. The ⋯, a
// right click and Shift+F10 open the same menu, drawn from this list. web/'s
// list is web/src/actions/rowActions.ts, which check-editor.mjs compares.

export type RowAction = {
  id: 'open' | 'openIn' | 'rename' | 'editProperty' | 'comment' | 'addRowBelow' | 'addSubItem' | 'move' | 'favorite' | 'copyLink' | 'duplicate' | 'moveToTrash';
  fn: MenuFunction;
  group: 'open' | 'edit' | 'place' | 'copy' | 'danger';
  /** A choice among values: drawn as a submenu. */
  choice?: true;
  /** Changes the row or the database: not for a person who may only read. */
  changes?: true;
  /** Only in a view that draws sub-items. */
  tree?: true;
};

export const ROW_ACTIONS: readonly RowAction[] = [
  { id: 'open', fn: 'open', group: 'open' },
  { id: 'openIn', fn: 'openIn', group: 'open', choice: true },
  { id: 'rename', fn: 'edit', group: 'edit', changes: true },
  { id: 'editProperty', fn: 'editProperty', group: 'edit', choice: true, changes: true },
  { id: 'comment', fn: 'comment', group: 'edit', changes: true },
  { id: 'addRowBelow', fn: 'addRowBelow', group: 'place', changes: true },
  { id: 'addSubItem', fn: 'addSubItem', group: 'place', changes: true, tree: true },
  { id: 'move', fn: 'moveRow', group: 'place', choice: true, changes: true },
  { id: 'favorite', fn: 'favourite', group: 'copy' },
  { id: 'copyLink', fn: 'copyLink', group: 'copy' },
  { id: 'duplicate', fn: 'duplicate', group: 'copy', changes: true },
  { id: 'moveToTrash', fn: 'delete', group: 'danger', changes: true },
];

/** What a row has in the current frontend, in this menu or on its page's own,
 *  that is not here, and why (SC-008). */
export const ROW_LEFT_OUT: readonly { id: string; reason: string }[] = [
  { id: 'moveToColumn', reason: 'A board’s, which is not drawn yet (group 3 of #1215); a row is dragged into another group.' },
  { id: 'saveAsTemplate', reason: 'Templates come with group 4 of #1215.' },
  { id: 'export', reason: 'Export comes with group 4 of #1215.' },
  { id: 'share', reason: 'Sharing comes with group 4 of #1215.' },
  { id: 'history', reason: 'Page history comes with group 4 of #1215.' },
];

/** The menu in its sections. */
export const rowMenu = (canWrite: boolean, tree: boolean): RowAction[][] =>
  (['open', 'edit', 'place', 'copy', 'danger'] as const).map((g) => ROW_ACTIONS.filter((a) => a.group === g && (canWrite || !a.changes) && (tree || !a.tree))).filter((s) => s.length > 0);
