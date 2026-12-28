import { useEffect, useMemo, useState } from 'react';
import { groupDrop, rowStep, type DrawnGroup, type DrawnRow as PlacedRow } from '../../../web/src/rowPlace';
import type { Row, RowSpot } from '../api';
import type { TableGroup, TableProps } from '../ui/Table';
import { childIds, keyOf, reordered, type DrawnRow } from './rowOrder';

// Where a table's rows may be moved, and what a move writes (spec 035, T048),
// on web/'s rules (rowPlace.ts): between the rows, into another group with
// that group's value, a sub-item among its own row's sub-items. A view's sort
// steps aside for this person alone, or the row would jump straight back.

export type RowMovesOptions = {
  /** In the view's order; null until they are here. */
  rows: readonly DrawnRow[] | null;
  groups: readonly TableGroup<DrawnRow>[] | undefined;
  /** What of them is on the screen, where that is not all (a document's first
   *  rows): a drop lands between these, a step up or down is among all. */
  drawn?: { rows: readonly DrawnRow[] | null; groups: readonly TableGroup<DrawnRow>[] | undefined };
  /** Before a row moves: it may land past those on the screen. */
  onMove?: (row: DrawnRow) => void;
  /** The relation that holds a row's sub-items. */
  subProp: string | undefined;
  /** The view is sorted, for this person. */
  sorted: boolean;
  dropSort: () => void;
  /** The values that put a row into another group; null where they cannot. */
  patch: (row: Row, from: string, to: string) => Record<string, unknown> | null;
  change: (row: string, prop: string, value: unknown) => void;
  /** `values`: those of the group it goes to, saved with the move. */
  place: (row: string, spot: RowSpot, values?: Readonly<Record<string, unknown>>) => void;
};

export type RowMoves = {
  table: NonNullable<TableProps<DrawnRow>['moveRow']>;
  /** Up or down among its neighbours, for the menu. */
  can: (row: DrawnRow, group: string, by: -1 | 1) => boolean;
  step: (row: DrawnRow, group: string, by: -1 | 1) => void;
};

const idOf = (key: string) => key.slice(key.lastIndexOf('/') + 1);

const placesOf = (rows: readonly DrawnRow[] | null, groups: readonly TableGroup<DrawnRow>[] | undefined): DrawnGroup[] => {
  const placed = (list: readonly DrawnRow[]): PlacedRow[] => list.map((r) => ({ id: keyOf(r), parentId: r.under?.path ?? null, depth: r.depth }));
  return groups ? groups.map((g) => ({ key: g.key, rows: g.open ? placed(g.rows) : [] })) : [{ key: '', rows: placed(rows ?? []) }];
};

export function useRowMoves({ rows, groups, drawn: seen, onMove, subProp, sorted, dropSort, patch, change, place }: RowMovesOptions): RowMoves {
  const all = useMemo(() => placesOf(rows, groups), [rows, groups]);
  const drawn = useMemo(() => (seen ? placesOf(seen.rows, seen.groups) : all), [seen, all]);
  const byKey = (key: string) => rows?.find((r) => keyOf(r) === key);

  /** What a drop does; null where it would do nothing. */
  const drop = (key: string, from: string, to: string, gap: number) => {
    // Its sort has not stepped aside yet: these are not the places it will go
    // between.
    if (sorted && !byKey(key)?.under) return null;
    const row = byKey(key);
    const found = row && groupDrop(drawn, key, from, drawn.findIndex((g) => g.key === to), gap);
    if (!found) return null;
    // A sub-item is where the row it is under is.
    const values = to === from ? {} : row.under ? null : patch(row, from, to);
    return values && { row, values, spot: found.spot };
  };
  const apply = (row: DrawnRow, spot: RowSpot | null, values: Record<string, unknown> = {}) => {
    if (!spot) {
      for (const [prop, value] of Object.entries(values)) change(row.id, prop, value);
      return;
    }
    const beside = { ...spot, anchor: idOf(spot.anchor) };
    const above = row.under?.row;
    if (!above) place(row.id, beside, values);
    else if (subProp) change(above.id, subProp, reordered(childIds(above, subProp), row.id, beside));
  };
  const stepOf = (key: string, group: string, by: -1 | 1) => rowStep(all.find((g) => g.key === group)?.rows ?? [], key, by);

  // A step in a sorted view is one in the order by hand, which is drawn first.
  const [waiting, setWaiting] = useState<{ key: string; group: string; by: -1 | 1 } | null>(null);
  const step = (from: DrawnRow, group: string, by: -1 | 1) => {
    // As it is now: a menu holds the row it was opened for, and with it an
    // older list of its row's sub-items.
    const row = byKey(keyOf(from));
    if (!row) return;
    onMove?.(row);
    if (sorted && !row.under) {
      dropSort();
      setWaiting({ key: keyOf(row), group, by });
      return;
    }
    const spot = stepOf(keyOf(row), group, by);
    if (spot) apply(row, spot);
  };
  useEffect(() => {
    if (!waiting || sorted) return;
    setWaiting(null);
    const row = byKey(waiting.key);
    if (row) step(row, waiting.group, waiting.by);
    // Only once the sort is gone.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting, sorted]);

  return {
    table: {
      start: (key) => {
        const row = byKey(key);
        if (row) onMove?.(row);
        // A sub-item's place is its row's, sorted or not.
        if (sorted && !row?.under) dropSort();
      },
      can: (key, from, to, gap) => !!drop(key, from, to, gap),
      move: (key, from, to, gap) => {
        const does = drop(key, from, to, gap);
        if (does) apply(does.row, does.spot, does.values);
      },
      step: (key, group, by) => {
        const row = byKey(key);
        if (row) step(row, group, by);
      },
    },
    can: (row, group, by) => (sorted && !row.under ? (rows?.length ?? 0) > 1 : !!stepOf(keyOf(row), group, by)),
    step,
  };
}
