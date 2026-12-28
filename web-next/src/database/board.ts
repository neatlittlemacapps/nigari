import { dropIndex } from '../../../web/src/boardDrag';
import { cellKey, dropPatch, inGroupOrder, laneIdsOf, lanesFor, laneValue, NO_VALUE as NO_LANE } from '../../../web/src/boardLanes';
import { subGroupProps } from '../../../web/src/quickFilters';
import { NO_VALUE } from '../../../web/src/rowGroups';
import { isSingleOptionType, type PropDef, type Sort, type ViewDef } from '../../../web/src/types';
import type { Row } from '../api';
import type { BoardCell } from '../ui/Board';

// What a board's columns and lanes are and where a card stands (spec 036, T012
// and T019 to T021), on web/'s rules (BoardView.tsx, boardLanes.ts,
// boardDrag.ts). A column's key is a group's (rowGroups.ts): the option, or the
// related row; '' for "No …", which is always last and also holds a card whose
// option is gone, so that no card is lost. A lane's key is web/'s, as each
// person's folded lanes are stored by it: NO_LANE for its "No …".

export { NO_LANE };

/** The property types a board makes its columns from (applyViewSpec's list). */
export const BOARD_TYPES: readonly string[] = ['select', 'status', 'multiselect', 'relation'];

/** The property the columns come from; none where the view names one that is
 *  gone, or the database has nothing to make columns from. */
export function boardProp(view: ViewDef, schema: readonly PropDef[]): PropDef | undefined {
  const id = view.groupBy || schema.find((p) => isSingleOptionType(p.type))?.id;
  return schema.find((p) => p.id === id && BOARD_TYPES.includes(p.type));
}

/** The property the lanes come from, when the view has a sub-group. */
export const laneProp = (view: ViewDef, schema: PropDef[], by: PropDef): PropDef | undefined => subGroupProps(schema, by.id).find((p) => p.id === view.subGroupBy);

export type Columns = {
  /** Every column in its order, the hidden ones in their places. */
  all: readonly string[];
  shown: readonly string[];
  hidden: readonly string[];
};

/** The columns in the view's order (plan R3), or the property's. `related`: the
 *  rows a relation points at; null, as is the answer, until they are known. */
export function columnsOf(view: ViewDef, prop: PropDef, related: ReadonlyMap<string, unknown> | null): Columns | null {
  if (prop.type === 'relation' && !related) return null;
  const own = prop.type === 'relation' ? [...related!.keys()] : (prop.options ?? []).map((o) => o.id);
  // A table grouped by a status's three groups keeps their keys when it is made
  // a board, and one may be spelt as an option's: they are not this board's
  // (server/viewgrouporder.go, checkGroupOrder).
  const kept = !view.statusGroups;
  const all = [...inGroupOrder(own, kept ? view.groupOrder : undefined), NO_VALUE];
  const out = new Set(kept ? view.hiddenGroups : undefined);
  return { all, shown: all.filter((k) => !out.has(k)), hidden: all.filter((k) => out.has(k)) };
}

/** The order of all of them once one stands before the `gap`th that is shown:
 *  the hidden ones keep their places among the others. */
export function columnsMoved({ all, shown }: Columns, key: string, gap: number): string[] {
  const rest = all.filter((k) => k !== NO_VALUE && k !== key);
  const drawn = shown.filter((k) => k !== NO_VALUE);
  const next = drawn.slice(gap).find((k) => k !== key);
  const last = drawn.filter((k) => k !== key).pop();
  const at = next !== undefined ? rest.indexOf(next) : last === undefined ? 0 : rest.indexOf(last) + 1;
  return [...rest.slice(0, at), key, ...rest.slice(at)];
}

/** `keys` in their order, and among them what `stored` has besides: each behind
 *  the one it stood behind. Not every group is on every screen (its rows are
 *  filtered away, or a related row is not this person's to see), and an order
 *  saved from one must not lose the others' places. No more of those than
 *  there is room for among `most`: values nobody has any more would fill the
 *  order for good, and leave none for what is on the screen. */
export function withStored(keys: readonly string[], stored: readonly string[] | undefined, most = Infinity): string[] {
  const here = new Set(keys);
  const out = [...keys];
  const there = new Set(keys);
  stored?.forEach((k, i) => {
    if (there.has(k)) return;
    there.add(k);
    out.splice(i ? out.indexOf(stored[i - 1]) + 1 : 0, 0, k);
  });
  for (let i = out.length - 1; i >= 0 && out.length > most; i--) if (!here.has(out[i])) out.splice(i, 1);
  return out;
}

/** The columns a card stands in: several, for a value that is a list. */
export const columnsIn = (value: unknown, known: Set<string>): string[] => laneIdsOf(value, known).map((k) => (k === NO_LANE ? NO_VALUE : k));

/** The value a column stands for. A drop puts it in the place of the old one. */
export const columnValue = (prop: PropDef, key: string): unknown => laneValue(prop, key === NO_VALUE ? NO_LANE : key);

type Cells = ReadonlyMap<string, readonly Row[]>;

/** A list nothing changed in stays the one it was in `before`: only the others
 *  are drawn again. */
function settled(filled: ReadonlyMap<string, readonly Row[]>, before: Cells | undefined): Cells {
  const cells = new Map<string, readonly Row[]>();
  for (const [k, now] of filled) {
    const was = before?.get(k);
    cells.set(k, was?.length === now.length && was.every((r, i) => r === now[i]) ? was : now);
  }
  return cells;
}

/** Each column's cards, in the rows' order. */
export function cardsBy(rows: readonly Row[], prop: PropDef, keys: readonly string[], before?: Cells): Cells {
  const known = new Set(keys.filter((k) => k !== NO_VALUE));
  const filled = new Map<string, Row[]>(keys.map((k) => [k, []]));
  for (const r of rows) for (const k of columnsIn(r.props[prop.id], known)) filled.get(k)!.push(r);
  return settled(filled, before);
}

/** The lanes in order: an option's all of them, else those the rows hold. */
export const laneKeys = (rows: readonly Row[], lane: PropDef): readonly string[] => lanesFor(lane, rows.map((r) => r.props[lane.id])).map((l) => l.id);

/** The lanes a card stands in: several, for a value that is a list. */
export const lanesIn = (row: Row, lane: PropDef, keys: readonly string[]): string[] => laneIdsOf(row.props[lane.id], new Set(keys.filter((k) => k !== NO_LANE)));

/** Where a cell's cards are kept in laneCells. */
export const cellAt = (lane: string, column: string): string => cellKey(lane, column);

/** The columns' cards again, each in the lanes it stands in. */
export function laneCells(columns: Cells, lane: PropDef, keys: readonly string[], before?: Cells): Cells {
  const known = new Set(keys.filter((k) => k !== NO_LANE));
  const filled = new Map<string, Row[]>();
  for (const [column, rows] of columns) {
    for (const k of keys) filled.set(cellAt(k, column), []);
    for (const r of rows) for (const k of laneIdsOf(r.props[lane.id], known)) filled.get(cellAt(k, column))!.push(r);
  }
  return settled(filled, before);
}

/** What a move from one cell to another writes, both values at once where both
 *  change; null where it cannot: a lane of a formula or rollup is nobody's to
 *  set. */
export function movePatch(row: Row, by: PropDef, lane: PropDef | undefined, from: BoardCell, to: BoardCell): Record<string, unknown> | null {
  if (!lane) return from.column === to.column ? null : { [by.id]: columnValue(by, to.column) };
  return dropPatch(cellAt(from.lane ?? NO_LANE, from.column), cellAt(to.lane ?? NO_LANE, to.column), by.id, lane.id, lane, (c) => columnValue(by, c), row.props[lane.id]);
}

/** Before which card of a cell a dropped one will stand: the view's order says
 *  so, not the pointer. `orderOf`: a row's place where the sort does not tell
 *  two apart. */
export function landing(cards: readonly Row[], row: Row, patch: Record<string, unknown>, sort: Sort | null, orderOf: (id: string) => number, schema: readonly PropDef[]): number {
  return dropIndex(cards, { ...row, props: { ...row.props, ...patch } }, sort, orderOf, schema);
}
