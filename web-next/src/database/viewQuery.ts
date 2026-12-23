import { orderedColumns } from '../../../web/src/columnOrder';
import { formatLocale, isReadableDay, isUnfinishedRelativeDay, setFormatLocale } from '../../../web/src/format';
import { quickFilterProps } from '../../../web/src/quickFilters';
import { leadCheckbox, movableColumns } from '../../../web/src/tableLead';
import type { Filter, PropDef, Sort, ViewDef } from '../../../web/src/types';
import { sortComparator } from '../../../web/src/viewSort';
import { mergeViewState, type PersonalViewState } from '../../../web/src/viewState';
import type { Row } from '../api';

// What a view asks the server for and how its answer is laid out (spec 035,
// T012), on web/'s own rules, so both frontends show the same rows in the same
// order (SC-001; held by web/tests/next-database-parity.mjs).

export type ViewQuery = { filters: Filter[]; sort: Sort | null };

/** Finished enough to filter by. An unfinished condition is not "match
 *  nothing" but "not asked yet", and stays out of the query. The rule of
 *  filterIsArmed in web/'s CollectionView.tsx, which cannot be imported (it is
 *  a screen) nor have the rule moved out of it here: twelve wiki screenshots
 *  are held to that file, and would all have to be taken again. The parity
 *  test runs both over the same views. */
function armed(f: Filter, isDate: boolean): boolean {
  const op = f.op ?? (f.value ? 'is' : 'is_not_empty');
  if (op === 'is_empty' || op === 'is_not_empty') return true;
  const live = (v: string) => (isDate && op !== 'contains' ? isReadableDay(v) : !isUnfinishedRelativeDay(v));
  if (op === 'between') return !!f.value && !!f.value2 && live(f.value) && live(f.value2);
  const values = f.values?.length ? f.values : f.value ? [f.value] : [];
  return values.some(live);
}

/** The view's filters and sort as this person sees them. */
export function viewQuery(view: ViewDef, schema: PropDef[], personal: PersonalViewState | undefined): ViewQuery {
  // A pick on a quick filter whose property is gone or changed its type would
  // narrow the view with nothing on screen to say so.
  const offered = new Set(quickFilterProps(schema).map((p) => p.id));
  const { filters, sort } = mergeViewState({ ...view, quickFilters: view.quickFilters?.filter((id) => offered.has(id)) }, personal);
  const dates = new Set(schema.filter((p) => p.type === 'date').map((p) => p.id));
  return {
    filters: filters.filter((f) => armed(f, dates.has(f.property))).map(({ property, op, value, values, value2 }) => ({ property, op, value, values, value2 })),
    sort,
  };
}

/** The rows in the view's order. The server sorts too; this is the order web/
 *  lays over its answer (letters in the reader's language, a status in its
 *  workflow's order), and where a changed value moves its row at once. */
export function inOrder(rows: readonly Row[], sort: Sort | null, schema: PropDef[]): readonly Row[] {
  if (!sort) return rows;
  // web/'s comparison has a language of its own, which its i18n sets there.
  const lang = document.documentElement.lang || 'en';
  if (formatLocale() !== lang) setFormatLocale(lang);
  return [...rows].sort(sortComparator(sort, schema));
}

/** A table's columns: the first checkbox leads the row, before its name
 *  (FR-005); the others follow in the view's own order, hidden ones left out. */
export function tableColumns(view: ViewDef, schema: PropDef[]): { lead?: PropDef; columns: PropDef[] } {
  const byId = new Map(schema.map((p) => [p.id, p]));
  const shown = orderedColumns([...byId.keys()], view.colOrder, view.hidden ?? []).map((id) => byId.get(id)!);
  const lead = leadCheckbox(shown);
  return { lead, columns: movableColumns(shown.map((p) => p.id), lead?.id).map((id) => byId.get(id)!) };
}
