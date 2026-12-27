import type { Row, RowSpot } from '../api';

// The order rows have by hand, and the tree a view draws them in (spec 035,
// T048). Pure: checked by scripts/check-rows.mjs.

/** The rows in the database's own order: a view without a sort. One the
 *  server has not placed yet comes last; equals keep the order they had. */
export function byPlace(rows: readonly Row[]): readonly Row[] {
  const at = (r: Row) => r.position ?? Infinity;
  if (rows.every((r, i) => i === 0 || at(rows[i - 1]) <= at(r))) return rows;
  return [...rows].sort((a, b) => (at(a) === at(b) ? 0 : at(a) - at(b)));
}

/** The rows with one put beside another, as the server will answer: halfway to
 *  the neighbour on that side, or one past the end. A row that is not here
 *  changes nothing. */
export function withPlace(rows: readonly Row[], id: string, { anchor, side }: RowSpot): readonly Row[] {
  if (id === anchor || !rows.some((r) => r.id === id)) return rows;
  const others = byPlace(rows).filter((r) => r.id !== id);
  const at = others.findIndex((r) => r.id === anchor);
  if (at < 0) return rows;
  const own = others[at].position ?? 0;
  const next = others[side === 'after' ? at + 1 : at - 1]?.position;
  const position = next !== undefined ? (own + next) / 2 : side === 'after' ? own + 1 : own - 1;
  return rows.map((r) => (r.id === id ? { ...r, position } : r));
}

/** A row as a table draws it. Without sub-items only the row; with them its
 *  place in the tree, where one row can be drawn under several others. */
export type DrawnRow = Row & {
  /** The ids down to it, its own last: what tells its copies apart. */
  path?: string;
  depth?: number;
  /** The path and the row it is drawn under. */
  under?: { path: string; row: Row };
  /** Whether it has rows under it, and whether they are folded away. */
  kids?: 'open' | 'folded';
};

export const keyOf = (r: DrawnRow) => r.path ?? r.id;

/** The ids of a row's sub-items, as its relation holds them. */
export const childIds = (r: Row, prop: string): string[] => (Array.isArray(r.props[prop]) ? (r.props[prop] as unknown[]).map(String) : []);

/** Each row that is nobody's sub-item, followed by the rows under it, theirs
 *  under them. A sub-item that is not among `rows` (a filter hides it) is left
 *  out. Rows that only hang under each other, in a loop, would be nowhere:
 *  the first of them is drawn at the top, and no row under itself. A row in a
 *  loop has its own rows under it once: ten rows that all name each other
 *  would be a million lines (code review). */
export function treeOf(rows: readonly Row[], prop: string, folded: ReadonlySet<string>): DrawnRow[][] {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const kidsOf = (r: Row) => [...new Set(childIds(r, prop))].filter((id) => byId.has(id) && id !== r.id);
  const child = new Set(rows.flatMap(kidsOf));
  const reached = new Set<string>();
  const reach = (from: Row) => {
    const todo = [from];
    for (let r = todo.pop(); r; r = todo.pop()) {
      if (reached.has(r.id)) continue;
      reached.add(r.id);
      for (const id of kidsOf(r)) todo.push(byId.get(id)!);
    }
  };
  const looped = inLoops(rows, kidsOf);
  const opened = new Set<string>();
  const tops = new Set<string>();
  for (const r of rows) {
    if (child.has(r.id)) continue;
    tops.add(r.id);
    reach(r);
  }
  for (const r of rows) {
    if (reached.has(r.id)) continue;
    tops.add(r.id);
    reach(r);
  }
  const visit = (r: Row, path: string, depth: number, above: readonly string[], under: DrawnRow['under'], out: DrawnRow[]) => {
    const again = looped.has(r.id) && opened.has(r.id);
    opened.add(r.id);
    const kids = again ? [] : kidsOf(r).filter((id) => !above.includes(id));
    const open = !folded.has(path);
    out.push({ ...r, path, depth, under, kids: kids.length ? (open ? 'open' : 'folded') : undefined });
    if (open) for (const id of kids) visit(byId.get(id)!, `${path}/${id}`, depth + 1, [...above, id], { path, row: r }, out);
    return out;
  };
  return rows.filter((r) => tops.has(r.id)).map((r) => visit(r, r.id, 0, [r.id], undefined, []));
}

/** The rows in a loop, or on the way from one loop to another: what is left
 *  when rows with nothing under them, or under nothing, are taken away until
 *  none is. */
function inLoops(rows: readonly Row[], kidsOf: (r: Row) => string[]): ReadonlySet<string> {
  const under = new Map(rows.map((r) => [r.id, kidsOf(r)]));
  const above = new Map<string, string[]>(rows.map((r) => [r.id, []]));
  for (const [id, kids] of under) for (const kid of kids) above.get(kid)!.push(id);
  const left = new Set(under.keys());
  const peel = (ends: ReadonlyMap<string, string[]>, next: ReadonlyMap<string, string[]>) => {
    const count = new Map([...left].map((id) => [id, ends.get(id)!.filter((x) => left.has(x)).length]));
    const todo = [...left].filter((id) => count.get(id) === 0);
    for (let id = todo.pop(); id !== undefined; id = todo.pop()) {
      left.delete(id);
      for (const x of next.get(id)!) {
        if (!left.has(x)) continue;
        count.set(x, count.get(x)! - 1);
        if (count.get(x) === 0) todo.push(x);
      }
    }
  };
  peel(under, above);
  peel(above, under);
  return left;
}

/** A row's sub-items with one put beside another. */
export function reordered(ids: readonly string[], id: string, { anchor, side }: RowSpot): string[] {
  const rest = ids.filter((x) => x !== id);
  const at = rest.indexOf(anchor);
  if (at < 0) return [...ids];
  rest.splice(side === 'after' ? at + 1 : at, 0, id);
  return rest;
}
