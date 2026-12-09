import type { PropDef, RowFilter } from '../../api';

// The database embed's filter (spec 033, T050), as pure decisions so
// check-editor.mjs can run them: what pressing a choice does to the view's
// filters, and what the chip says about them.

/** The values a condition compares against: its set, else its one value
 *  (web/'s filterValues: a condition never carries both). */
const valuesOf = (f: RowFilter) => (f.values?.length ? f.values : f.value ? [f.value] : []);

/** The filters after a press on one of a property's choices: added to that
 *  property's "is" condition, or taken out of it; a condition left with no
 *  value goes. Conditions on other properties, or of another kind, are kept
 *  as they are, in their place. */
export function toggleChoice(filters: RowFilter[], property: string, option: string): RowFilter[] {
  const at = filters.findIndex((f) => f.property === property && (f.op ?? 'is') === 'is');
  if (at < 0) return [...filters, { property, op: 'is', value: '', values: [option] }];
  const had = valuesOf(filters[at]);
  const values = had.includes(option) ? had.filter((v) => v !== option) : [...had, option];
  if (values.length === 0) return filters.filter((_, i) => i !== at);
  const next = filters.slice();
  next[at] = { property, op: 'is', value: '', values };
  return next;
}

export type FilterSummary =
  | { kind: 'none' }
  | { kind: 'one'; property: string; values: string[]; negated: boolean }
  | { kind: 'many'; count: number };

/** What the chip says: nothing set, one is/is-not condition by name ("Status
 *  is Next"), or how many there are. */
export function summarizeFilters(filters: RowFilter[], schema: PropDef[]): FilterSummary {
  if (filters.length === 0) return { kind: 'none' };
  const [f] = filters;
  const op = f.op ?? 'is';
  const prop = schema.find((p) => p.id === f.property);
  if (filters.length === 1 && prop && (op === 'is' || op === 'is_not') && valuesOf(f).length > 0) {
    const name = (v: string) => prop.options?.find((o) => o.id === v)?.name ?? v;
    return { kind: 'one', property: prop.name, values: valuesOf(f).map(name), negated: op === 'is_not' };
  }
  return { kind: 'many', count: filters.length };
}
