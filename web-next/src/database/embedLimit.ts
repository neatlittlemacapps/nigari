import { limitRows } from '../../../web/src/embedRows';

// Which rows a database inside a document draws (spec 035, FR-019): the first
// ones, by web/'s rule (embedRows.ts), and what somebody here just made or
// moved. The figures and counts stay those of all rows; only drawing stops.

type TreeRow = { depth?: number };
const startsTree = (r: TreeRow) => !r.depth;

/** Without groups. `more`: some are left out. */
export function limitTrees<R extends TreeRow>(rows: readonly R[] | null, limit: number, reveal: (row: R) => boolean): { rows: readonly R[] | null; more: boolean } {
  if (!rows) return { rows, more: false };
  const shown = limitRows(rows as R[], limit, reveal, startsTree);
  return { rows: shown, more: shown.length < rows.length };
}

/** With groups: the limit is that of the whole table, spent group by group in
 *  their order. A header alone (folded, or empty) takes the room of a row, or
 *  a hundred folded groups would push the text away as rows did. Once it is
 *  spent a group is left out, but for one with a revealed row in it, and one
 *  just added (`keep`). */
export function limitGroups<R extends TreeRow, G extends { key: string; open: boolean; rows: readonly R[] }>(groups: readonly G[], limit: number, reveal: (row: R) => boolean, keep: (key: string) => boolean): { groups: readonly G[]; more: boolean } {
  let left = limit;
  let more = false;
  const shown: G[] = [];
  for (const g of groups) {
    const rows = g.open ? limitRows(g.rows as R[], Math.max(left, 0), reveal, startsTree) : g.rows;
    if (g.open && rows.length < g.rows.length) more = true;
    if (left > 0 || keep(g.key) || g.rows.some(reveal)) shown.push(rows === g.rows ? g : { ...g, rows });
    else more = true;
    left -= g.open ? Math.max(rows.length, 1) : 1;
  }
  return more ? { groups: shown, more } : { groups, more };
}
