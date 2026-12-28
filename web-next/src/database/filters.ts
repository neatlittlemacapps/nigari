import { quickFilterProps, MAX_QUICK_FILTERS } from '../../../web/src/quickFilters';
import type { Filter, FilterOp, PropDef, ViewDef } from '../../../web/src/types';
import { mergeViewState, type PersonalViewState } from '../../../web/src/viewState';

// A view's filters as the filter bar changes them (spec 035, T028, T029), as
// pure decisions: which conditions a type takes, what survives a change of
// condition, and what Save for everyone stores. The conditions and the shapes
// are web/'s (its FilterSortControls), so a filter made in either frontend is
// read and changed in the other.

/** The condition a stored filter means: old ones carry none. */
export const opOf = (f: Filter): FilterOp => f.op ?? (f.value ? 'is' : 'is_not_empty');
/** What it compares against: its set, else its one value. Never both. */
export const valuesOf = (f: Filter): string[] => (f.values?.length ? f.values : f.value ? [f.value] : []);
export const takesValue = (op: FilterOp) => op !== 'is_empty' && op !== 'is_not_empty';
export const isGroupOp = (op: FilterOp) => op === 'group_is' || op === 'group_is_not';

/** Asked about with several values at once: those picked from a list. */
const SEVERAL = new Set(['select', 'multiselect', 'status', 'relation', 'backrelation']);
export const takesSeveral = (prop: PropDef, op: FilterOp) => isGroupOp(op) || (SEVERAL.has(prop.type) && (op === 'is' || op === 'is_not'));

/** The conditions a property of this type can be asked, web/'s list. */
export function opsFor(type: PropDef['type']): FilterOp[] {
  switch (type) {
    // The stored list of files has nothing else to compare (spec 028).
    case 'files':
      return ['is_not_empty', 'is_empty'];
    case 'number':
    case 'rollup':
    case 'formula':
    case 'date':
      return ['is', 'is_not', 'gt', 'lt', 'between', 'is_empty', 'is_not_empty'];
    case 'status':
      return ['is', 'is_not', 'group_is', 'group_is_not', 'is_empty', 'is_not_empty'];
    case 'text':
    case 'person':
      return ['is', 'is_not', 'contains', 'is_empty', 'is_not_empty'];
    default:
      return ['is', 'is_not', 'is_empty', 'is_not_empty'];
  }
}

/** Whether the bar can change it. An agent may store a condition no interface
 *  offers: that one is kept as it is, and can only be removed. */
export function isEditable(f: Filter, prop: PropDef | undefined): prop is PropDef {
  if (!prop) return false;
  const op = opOf(f);
  return opsFor(prop.type).includes(op) && (valuesOf(f).length <= 1 || takesSeveral(prop, op));
}

/** The value a new row is given for a property, a list with the one value a
 *  filter asks for: the server leaves that alone once a value is given. */
export function withAsked(prop: string, value: unknown, filters: readonly Filter[] = []): unknown {
  if (!Array.isArray(value)) return value;
  const asked = filters.filter((f) => f.property === prop && opOf(f) === 'is' && valuesOf(f).length === 1).map((f) => valuesOf(f)[0]);
  return [...new Set([...asked, ...value])];
}

/** Without any value yet: it narrows nothing, and Save for everyone makes it a
 *  quick filter where it can. */
export const isBlank = (f: Filter) => takesValue(opOf(f)) && valuesOf(f).length === 0 && !f.value2;

/** The filter + Filter starts with. */
export const newFilter = (prop: PropDef): Filter => ({ property: prop.id, op: opsFor(prop.type)[0], value: '' });

/** Another condition, keeping the values that still mean something under it. */
export function withOp(f: Filter, op: FilterOp, prop: PropDef): Filter {
  const was = opOf(f);
  // Options, groups, people and typed text are different vocabularies.
  const sameWords = isGroupOp(op) === isGroupOp(was) && (prop.type !== 'person' || (op === 'contains') === (was === 'contains'));
  if (!takesValue(op) || !sameWords) return { property: f.property, op, value: '' };
  if (takesSeveral(prop, op)) return withValues({ ...f, op }, valuesOf(f), prop);
  return { property: f.property, op, value: valuesOf(f)[0] ?? '', ...(op === 'between' && f.value2 ? { value2: f.value2 } : {}) };
}

/** The same condition with other values: a set where it takes several, else
 *  the one value. */
export function withValues(f: Filter, values: string[], prop: PropDef): Filter {
  const op = opOf(f);
  return takesSeveral(prop, op) ? { property: f.property, op, value: '', values } : { property: f.property, op, value: values[0] ?? '' };
}

/** The view with only those quick filters that still are: a pick for a
 *  property that is gone or changed its type would narrow the view with
 *  nothing on screen to say so. */
export function withLiveQuickFilters(view: ViewDef, schema: PropDef[]): ViewDef {
  const offered = new Set(quickFilterProps(schema).map((p) => p.id));
  return { ...view, quickFilters: (view.quickFilters ?? []).filter((id) => offered.has(id)) };
}

export type Saved = {
  /** What the view gets. */
  patch: Pick<ViewDef, 'filters' | 'sort' | 'quickFilters'>;
  /** Without a value and unable to be a quick filter: still the person's own. */
  kept: Filter[];
};

/** Save for everyone: what the person sees becomes the view's, the picks of
 *  its quick filters included (as in web/); a filter without a value becomes a
 *  quick filter, where its type may be one and the view has room. */
export function savedForEveryone(stored: ViewDef, schema: PropDef[], personal: PersonalViewState | undefined): Saved {
  const view = withLiveQuickFilters(stored, schema);
  const { filters, sort } = mergeViewState(view, personal);
  const able = new Set(quickFilterProps(schema).map((p) => p.id));
  const quick = [...(view.quickFilters ?? [])];
  const kept: Filter[] = [];
  for (const f of filters.filter(isBlank)) {
    if (quick.includes(f.property)) continue;
    if (able.has(f.property) && quick.length < MAX_QUICK_FILTERS) quick.push(f.property);
    else kept.push(f);
  }
  return { patch: { filters: filters.filter((f) => !isBlank(f)), sort, quickFilters: quick }, kept };
}
