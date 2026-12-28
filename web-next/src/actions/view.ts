import type { MenuFunction } from '../editor/menuIcons';

// What a person can do to one of a database's views, listed once (spec 035,
// T045; the Content actions row in .specify/memory/surfaces.md): a tab's menu
// and, on a phone, the sheet behind the view's button. Everything here is the
// view's, for everyone, so none of it is offered while the views are locked;
// Unlock is on the lock itself.
//
// `table`: about how a table draws its rows. A view of a kind this frontend
// does not draw yet has only what belongs to every view, so nothing of it is
// changed unseen (FR-014). `ofDatabase`: not of a document's own views, which
// whoever may write the document may change.

export type ViewAction = {
  id: 'rename' | 'propertyVisibility' | 'openRowsIn' | 'quickFilters' | 'subItems' | 'moveLeft' | 'moveRight' | 'lockViews' | 'remove';
  fn: MenuFunction;
  group: 'name' | 'settings' | 'row' | 'danger';
  table?: true;
  ofDatabase?: true;
  /** A choice among values, or several: drawn as a submenu. */
  choice?: true;
};

export const VIEW_ACTIONS: readonly ViewAction[] = [
  { id: 'rename', fn: 'edit', group: 'name' },
  { id: 'propertyVisibility', fn: 'propertyVisibility', group: 'settings', table: true, choice: true },
  { id: 'openRowsIn', fn: 'openRowsIn', group: 'settings', table: true, choice: true },
  { id: 'quickFilters', fn: 'quickFilters', group: 'settings', table: true, choice: true },
  { id: 'subItems', fn: 'subItems', group: 'settings', table: true, choice: true },
  { id: 'moveLeft', fn: 'moveLeft', group: 'row' },
  { id: 'moveRight', fn: 'moveRight', group: 'row' },
  { id: 'lockViews', fn: 'lockViews', group: 'row', ofDatabase: true },
  { id: 'remove', fn: 'delete', group: 'danger' },
];

/** What the current frontend's view settings have beside these, and why it is
 *  not here. */
export const VIEW_LEFT_OUT: readonly { id: string; reason: string }[] = [
  { id: 'layout', reason: 'Only tables are drawn: another layout is offered once it can be (FR-013).' },
  { id: 'cardImage', reason: 'A gallery’s, which is not drawn yet.' },
  { id: 'timelineDates', reason: 'A calendar’s and a timeline’s, which are not drawn yet.' },
  { id: 'subGroupBy', reason: 'A board’s, which is not drawn yet.' },
];

/** The menu in its sections. */
export const viewMenu = (isTable: boolean, inDocument = false): ViewAction[][] =>
  (['name', 'settings', 'row', 'danger'] as const).map((g) => VIEW_ACTIONS.filter((a) => a.group === g && (isTable || !a.table) && !(inDocument && a.ofDatabase))).filter((s) => s.length > 0);
