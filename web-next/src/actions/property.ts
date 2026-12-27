import type { MenuFunction } from '../editor/menuIcons';

// Everything a person can do to a database's property, listed once (spec 035,
// T039; the Content actions row in .specify/memory/surfaces.md): its column's
// heading, its name on a row's page and the panel with all properties draw
// from this list, so no place offers a set of its own. web/'s list is
// web/src/actions/propertyActions.ts, which check-editor.mjs compares.
//
// Rename and Edit property are not in the panel's list: there the name and
// the settings are the panel itself.

export type PropertyPlace = 'heading' | 'rowPage' | 'panel';

export type PropertyAction = {
  id: 'rename' | 'editProperty' | 'calculate' | 'rowPageVisibility' | 'duplicate' | 'delete';
  fn: MenuFunction;
  group: 'name' | 'rowPage' | 'copy' | 'danger';
  places: readonly PropertyPlace[];
  /** Changes the view, not the property: refused while the views are locked. */
  view?: true;
};

export const PROPERTY_ACTIONS: readonly PropertyAction[] = [
  { id: 'rename', fn: 'edit', group: 'name', places: ['heading', 'rowPage'] },
  { id: 'editProperty', fn: 'editProperty', group: 'name', places: ['heading', 'rowPage'] },
  { id: 'calculate', fn: 'calculate', group: 'name', places: ['heading'], view: true },
  { id: 'rowPageVisibility', fn: 'rowPageVisibility', group: 'rowPage', places: ['rowPage'] },
  { id: 'duplicate', fn: 'duplicate', group: 'copy', places: ['heading', 'rowPage', 'panel'] },
  { id: 'delete', fn: 'delete', group: 'danger', places: ['heading', 'rowPage', 'panel'] },
];

/** What web/'s list has that this one leaves for later, and why. An entry
 *  without a reason fails check-editor.mjs. */
export const PROPERTY_LEFT_OUT: readonly { id: string; reason: string }[] = [
  { id: 'moveLeft', reason: 'The view’s column order comes with the view’s settings (spec 035, T046).' },
  { id: 'moveRight', reason: 'The view’s column order comes with the view’s settings (spec 035, T046).' },
  { id: 'hideInView', reason: 'Which properties a view shows comes with the view’s settings (spec 035, T045).' },
];

/** A place's menu in its sections. `mayEdit`: may change the database;
 *  `maySave`: may change the view for everyone. */
export const propertyMenu = (place: PropertyPlace, mayEdit: boolean, maySave: boolean): PropertyAction[][] =>
  (['name', 'rowPage', 'copy', 'danger'] as const)
    .map((g) => PROPERTY_ACTIONS.filter((a) => a.group === g && a.places.includes(place) && (a.view ? maySave : mayEdit)))
    .filter((s) => s.length > 0);
