import { dropIndex } from '../../../web/src/boardDrag';
import { laneIdsOf, laneValue, NO_VALUE as NO_LANE } from '../../../web/src/boardLanes';
import { NO_VALUE } from '../../../web/src/rowGroups';
import { isSingleOptionType, type PropDef, type Sort, type ViewDef } from '../../../web/src/types';
import type { Row } from '../api';

// What a board's columns are and where a card stands (spec 036, T012), on
// web/'s rules (BoardView.tsx, boardLanes.ts, boardDrag.ts). A column's key is
// a group's (rowGroups.ts): the option, or the related row; '' for "No …",
// which is always last and also holds a card whose option is gone, so that no
// card is lost.

/** The property types a board makes its columns from (applyViewSpec's list). */
export const BOARD_TYPES: readonly string[] = ['select', 'status', 'multiselect', 'relation'];

/** The property the columns come from; none where the view names one that is
 *  gone, or the database has nothing to make columns from. */
export function boardProp(view: ViewDef, schema: readonly PropDef[]): PropDef | undefined {
  const id = view.groupBy || schema.find((p) => isSingleOptionType(p.type))?.id;
  return schema.find((p) => p.id === id && BOARD_TYPES.includes(p.type));
}

/** The columns in order. `related`: the rows a relation points at; null, as is
 *  the answer, until they are known. */
export function columnKeys(prop: PropDef, related: ReadonlyMap<string, unknown> | null): readonly string[] | null {
  if (prop.type !== 'relation') return [...(prop.options ?? []).map((o) => o.id), NO_VALUE];
  return related && [...related.keys(), NO_VALUE];
}

/** The columns a card stands in: several, for a value that is a list. */
export const columnsIn = (value: unknown, known: Set<string>): string[] => laneIdsOf(value, known).map((k) => (k === NO_LANE ? NO_VALUE : k));

/** The value a column stands for. A drop puts it in the place of the old one. */
export const columnValue = (prop: PropDef, key: string): unknown => laneValue(prop, key === NO_VALUE ? NO_LANE : key);

/** Each column's cards, in the rows' order. A column nothing changed in keeps
 *  the list it had in `before`: only the others are drawn again. */
export function cardsBy(rows: readonly Row[], prop: PropDef, keys: readonly string[], before?: ReadonlyMap<string, readonly Row[]>): ReadonlyMap<string, readonly Row[]> {
  const known = new Set(keys.filter((k) => k !== NO_VALUE));
  const cells = new Map<string, readonly Row[]>();
  const filled = new Map<string, Row[]>(keys.map((k) => [k, []]));
  for (const r of rows) for (const k of columnsIn(r.props[prop.id], known)) filled.get(k)!.push(r);
  for (const [k, now] of filled) {
    const was = before?.get(k);
    cells.set(k, was?.length === now.length && was.every((r, i) => r === now[i]) ? was : now);
  }
  return cells;
}

/** Before which card of a column a dropped one will stand: the view's order
 *  says so, not the pointer. `orderOf`: a row's place where the sort does not
 *  tell two apart. */
export function landing(cards: readonly Row[], row: Row, prop: PropDef, to: string, sort: Sort | null, orderOf: (id: string) => number, schema: readonly PropDef[]): number {
  return dropIndex(cards, { ...row, props: { ...row.props, [prop.id]: columnValue(prop, to) } }, sort, orderOf, schema);
}
