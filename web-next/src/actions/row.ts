import type { MenuFunction } from '../editor/menuIcons';
import type { DrawnKind } from './view';

// Everything a person can do to a database's row from a view, listed once
// (spec 035, T016 and T047; spec 036, T013; the Content actions row in
// .specify/memory/surfaces.md), as actions/page.ts does for a page. The ⋯, a
// right click and Shift+F10 open the same menu, drawn from this list. web/'s
// list is web/src/actions/rowActions.ts, which check-editor.mjs compares.

export type RowAction = {
  id: 'open' | 'openIn' | 'rename' | 'editProperty' | 'comment' | 'addRowBelow' | 'addSubItem' | 'move' | 'moveToColumn' | 'moveToLane' | 'moveToDate' | 'changeEnds' | 'favorite' | 'copyLink' | 'duplicate' | 'history' | 'moveToTrash';
  fn: MenuFunction;
  group: 'open' | 'edit' | 'place' | 'copy' | 'about' | 'danger';
  /** A choice among values: drawn as a submenu. */
  choice?: true;
  /** Changes the row or the database: not for a person who may only read. */
  changes?: true;
  /** Only in a view that draws sub-items. */
  tree?: true;
  /** Only in these kinds of view. A board's card edits nothing in place, and
   *  its order in a column is the view's: no property to edit, no place to
   *  choose. A gallery's edits its options, and is not dragged. The
   *  rows behind a part of a chart are a list, of a few of the rows: they have
   *  no place among the others there. A calendar's place is its date, and a
   *  timeline's its two dates: the second is offered where the view has an
   *  end. */
  only?: readonly DrawnKind[];
};

export const ROW_ACTIONS: readonly RowAction[] = [
  { id: 'open', fn: 'open', group: 'open' },
  { id: 'openIn', fn: 'openIn', group: 'open', choice: true },
  { id: 'rename', fn: 'edit', group: 'edit', changes: true },
  { id: 'editProperty', fn: 'editProperty', group: 'edit', choice: true, changes: true, only: ['table', 'list', 'gallery', 'chart'] },
  { id: 'comment', fn: 'comment', group: 'edit', changes: true },
  { id: 'addRowBelow', fn: 'addRowBelow', group: 'place', changes: true, only: ['table', 'list'] },
  { id: 'addSubItem', fn: 'addSubItem', group: 'place', changes: true, tree: true, only: ['table'] },
  { id: 'move', fn: 'moveRow', group: 'place', choice: true, changes: true, only: ['table', 'list'] },
  { id: 'moveToColumn', fn: 'moveToColumn', group: 'place', choice: true, changes: true, only: ['board'] },
  { id: 'moveToLane', fn: 'moveToLane', group: 'place', choice: true, changes: true, only: ['board'] },
  { id: 'moveToDate', fn: 'moveToDate', group: 'place', changes: true, only: ['calendar', 'timeline'] },
  { id: 'changeEnds', fn: 'changeEnds', group: 'place', changes: true, only: ['timeline'] },
  { id: 'favorite', fn: 'favourite', group: 'copy' },
  { id: 'copyLink', fn: 'copyLink', group: 'copy' },
  { id: 'duplicate', fn: 'duplicate', group: 'copy', changes: true },
  { id: 'history', fn: 'versionHistory', group: 'about' },
  { id: 'moveToTrash', fn: 'delete', group: 'danger', changes: true },
];

/** What a row has in the current frontend, in this menu or on its page's own,
 *  that is not here, and why (SC-008). */
export const ROW_LEFT_OUT: readonly { id: string; reason: string }[] = [
  { id: 'saveAsTemplate', reason: 'Templates come with group 4 of #1215.' },
  { id: 'export', reason: 'Export comes with group 4 of #1215.' },
  { id: 'share', reason: 'Sharing comes with group 4 of #1215.' },
];

/** The menu in its sections. */
export const rowMenu = (canWrite: boolean, tree: boolean, kind: DrawnKind = 'table'): RowAction[][] =>
  (['open', 'edit', 'place', 'copy', 'about', 'danger'] as const).map((g) => ROW_ACTIONS.filter((a) => a.group === g && (canWrite || !a.changes) && (tree || !a.tree) && (!a.only || a.only.includes(kind)))).filter((s) => s.length > 0);
