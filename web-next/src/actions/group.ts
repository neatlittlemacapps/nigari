import type { MenuFunction } from '../editor/menuIcons';

// What a person can do to one group of a table from its header, listed once
// (spec 035, T032; the Content actions row in .specify/memory/surfaces.md):
// web/'s list (web/src/actions/groupActions.ts, which check-editor.mjs
// compares) with this frontend's icons. The ⋯, a right click and Shift+F10
// open the same menu. Hiding is the view's, for everyone; folding is the
// person's own.

export type GroupAction = {
  id: 'hideGroup' | 'collapseAll' | 'expandAll';
  fn: MenuFunction;
  section: 'view' | 'fold';
};

export const GROUP_ACTIONS: readonly GroupAction[] = [
  { id: 'hideGroup', fn: 'hideInView', section: 'view' },
  { id: 'collapseAll', fn: 'collapseAll', section: 'fold' },
  { id: 'expandAll', fn: 'expandAll', section: 'fold' },
];

/** What a person can do to a board's column from its heading (spec 036, T019
 *  and T020): where it stands and whether it is shown, both the view's. web/
 *  has neither (#1179). A press on the heading opens the menu, so that what
 *  dragging does can be done without it. `by`: not for the last, "No …". */
export type ColumnAction = { id: 'moveLeft' | 'moveRight' | 'hideColumn'; fn: MenuFunction; by?: -1 | 1 };
export const COLUMN_ACTIONS: readonly ColumnAction[] = [
  { id: 'moveLeft', fn: 'moveLeft', by: -1 },
  { id: 'moveRight', fn: 'moveRight', by: 1 },
  { id: 'hideColumn', fn: 'hideInView' },
];

/** The menu in its sections; `maySave`: may change the view for everyone. */
export const groupMenu = (maySave: boolean): GroupAction[][] =>
  (['view', 'fold'] as const).map((s) => GROUP_ACTIONS.filter((a) => a.section === s && (maySave || s !== 'view'))).filter((s) => s.length > 0);
