// What changing a view's layout comes to (spec 018, R3, R6), without the
// person: whether a public form link ends, what is saved, and which default the
// new layout was given. The questions and the words are each frontend's own
// (web/'s layoutChange.ts); the answers are these, for both (spec 035, R1).

import type { PropDef, ViewDef } from './types';
import { newDateProperty, switchLayout } from './viewLayout';

/** The database's only form view is about to stop being one, so a public form
 *  link, if there is one, stops working (FR-008). An embed's views have none. */
export function endsFormLink(views: ViewDef[], view: ViewDef, embedded: boolean): boolean {
  return view.type === 'form' && !embedded && views.filter((v) => v.type === 'form').length === 1;
}

export interface SettledLayout {
  /** The view as it was, and as it becomes. */
  before: ViewDef;
  view: ViewDef;
  views: ViewDef[];
  /** The very schema given when no property had to be added. */
  schema: PropDef[];
}

/** The switch on what is current. `added` is the date property the person
 *  agreed to: left out when someone added one meanwhile, and given a free id
 *  and name when its own was taken. Null when the view is gone. */
export function settleLayout(
  now: { views: ViewDef[]; schema: PropDef[] },
  viewId: string,
  type: ViewDef['type'],
  label: (type: ViewDef['type']) => string,
  added: PropDef | null,
): SettledLayout | null {
  const before = now.views.find((v) => v.id === viewId);
  if (!before) return null;
  let schema = now.schema;
  if (added && switchLayout(before, type, schema, label).needsDate) {
    const prop = schema.some((p) => p.id === added.id) ? newDateProperty(schema, added.name) : added;
    schema = [...schema, prop];
  }
  const { view } = switchLayout(before, type, schema, label);
  return { before, view, views: now.views.map((v) => (v.id === viewId ? view : v)), schema };
}

export type GivenDefault = { kind: 'grouped' | 'dates' | 'counted'; name: string } | { kind: 'chart' };

/** The default the switch gave the view; null when it chose nothing (the view
 *  already had what the layout needs). */
export function givenDefault(before: ViewDef, after: ViewDef, schema: PropDef[]): GivenDefault | null {
  const name = (id: string | undefined) => schema.find((p) => p.id === id)?.name;
  switch (after.type) {
    case 'board': {
      const g = name(after.groupBy);
      return g && after.groupBy !== before.groupBy ? { kind: 'grouped', name: g } : null;
    }
    case 'calendar':
    case 'timeline': {
      const d = name(after.dateProp);
      return d && after.dateProp !== before.dateProp ? { kind: 'dates', name: d } : null;
    }
    case 'chart': {
      if (before.chartKind && after.groupBy === before.groupBy) return null;
      const g = name(after.groupBy);
      return g ? { kind: 'counted', name: g } : { kind: 'chart' };
    }
  }
  return null;
}
