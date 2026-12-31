import type { MenuFunction } from '../editor/menuIcons';

// What a person can do to one of a database's views, listed once (spec 035,
// T045; the Content actions row in .specify/memory/surfaces.md): a tab's menu
// and, on a phone, the sheet behind the view's button. Everything here is the
// view's, for everyone, so none of it is offered while the views are locked;
// Unlock is on the lock itself.
//
// `kinds`: about how views of these kinds draw their rows. A view of a kind
// this frontend does not draw yet has only what belongs to every view, so
// nothing of it is changed unseen (FR-014). `ofDatabase`: not of a document's
// own views, which whoever may write the document may change.

/** The kinds of view that are drawn, in the order they are offered (spec 036,
 *  FR-013). */
export const DRAWN_KINDS = ['table', 'board', 'list', 'gallery', 'calendar', 'timeline', 'chart', 'form'] as const;
export type DrawnKind = (typeof DRAWN_KINDS)[number];
export const isDrawn = (type: string): type is DrawnKind => (DRAWN_KINDS as readonly string[]).includes(type);
/** Those a document's own view can be: a form is not among them, as in web/
 *  (embedViewType). Its public link is the database's. */
export const drawnKinds = (inDocument: boolean): readonly DrawnKind[] => (inDocument ? DRAWN_KINDS.filter((k) => k !== 'form') : DRAWN_KINDS);
/** Those that show rows: a form makes them. */
const SHOW_ROWS = DRAWN_KINDS.filter((k) => k !== 'form');

export type ViewAction = {
  id: 'rename' | 'layout' | 'propertyVisibility' | 'openRowsIn' | 'cardImage' | 'dateProperty' | 'startDate' | 'endDate' | 'quickFilters' | 'subItems' | 'moveLeft' | 'moveRight' | 'lockViews' | 'remove';
  fn: MenuFunction;
  group: 'name' | 'settings' | 'row' | 'danger';
  kinds?: readonly DrawnKind[];
  ofDatabase?: true;
  /** A choice among values, or several: drawn as a submenu. */
  choice?: true;
};

export const VIEW_ACTIONS: readonly ViewAction[] = [
  { id: 'rename', fn: 'edit', group: 'name' },
  { id: 'layout', fn: 'viewLayout', group: 'settings', kinds: DRAWN_KINDS, choice: true },
  { id: 'propertyVisibility', fn: 'propertyVisibility', group: 'settings', kinds: DRAWN_KINDS, choice: true },
  { id: 'openRowsIn', fn: 'openRowsIn', group: 'settings', kinds: SHOW_ROWS, choice: true },
  { id: 'cardImage', fn: 'cardImage', group: 'settings', kinds: ['gallery'], choice: true },
  { id: 'dateProperty', fn: 'dateProperty', group: 'settings', kinds: ['calendar'], choice: true },
  // web/ has these two as one, timelineDates.
  { id: 'startDate', fn: 'startDate', group: 'settings', kinds: ['timeline'], choice: true },
  { id: 'endDate', fn: 'endDate', group: 'settings', kinds: ['timeline'], choice: true },
  // Not a chart's: web/ has none there either.
  { id: 'quickFilters', fn: 'quickFilters', group: 'settings', kinds: SHOW_ROWS.filter((k) => k !== 'chart'), choice: true },
  { id: 'subItems', fn: 'subItems', group: 'settings', kinds: ['table'], choice: true },
  { id: 'moveLeft', fn: 'moveLeft', group: 'row' },
  { id: 'moveRight', fn: 'moveRight', group: 'row' },
  { id: 'lockViews', fn: 'lockViews', group: 'row', ofDatabase: true },
  { id: 'remove', fn: 'delete', group: 'danger' },
];

/** What the current frontend's view settings have beside these, and where it is
 *  here. Nothing of them is left out (spec 036, T051). */
export const VIEW_ELSEWHERE: readonly { id: string; reason: string }[] = [
  { id: 'timelineScale', reason: 'On the timeline itself, beside Today (spec 036, R4).' },
  { id: 'chartSettings', reason: 'On the chart itself, beside Save chart as (spec 036, T042).' },
  { id: 'subGroupBy', reason: 'In a board’s Group panel, beside its columns (spec 036, T021).' },
];

/** The menu in its sections, for a view of this kind; undefined: one that is
 *  not drawn yet. */
export const viewMenu = (kind: DrawnKind | undefined, inDocument = false): ViewAction[][] =>
  (['name', 'settings', 'row', 'danger'] as const).map((g) => VIEW_ACTIONS.filter((a) => a.group === g && (!a.kinds || (!!kind && a.kinds.includes(kind))) &&!(inDocument && a.ofDatabase))).filter((s) => s.length > 0);
