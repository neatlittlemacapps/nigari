// How the arrow keys move in ui/Table (spec 035, T007): the grid pattern of
// the ARIA practices, as pure rules so check-table.mjs can hold them without a
// browser. A line is anything the table draws across its width: a group's
// header, the headings, a row, a foot.

/** The keys of the name's column and the leading checkbox's. Here, so that who
 *  works out a table's figures does not load the table itself. */
export const NAME = '__name';
export const LEAD = '__lead';

export type Line = { id: string; cells: number };
export type At = { line: string; cell: number };

/** Where a key takes the cell in focus; null for a key that moves nothing, or
 *  at the edge. A line with fewer cells (a group's header) is stepped through
 *  without losing the column: `cell` is kept, and read through cellOn(). */
export function step(lines: readonly Line[], at: At, key: string, mod: boolean, indexOf: (id: string) => number): At | null {
  const i = indexOf(at.line);
  const line = lines[i];
  if (!line) return null;
  const cell = cellOn(line, at.cell);
  const to = (next: At) => (next.line === at.line && next.cell === cell ? null : next);
  switch (key) {
    case 'ArrowDown':
      return mod || !lines[i + 1] ? null : { line: lines[i + 1].id, cell: at.cell };
    case 'ArrowUp':
      return mod || !lines[i - 1] ? null : { line: lines[i - 1].id, cell: at.cell };
    case 'ArrowRight':
      return mod || cell + 1 >= line.cells ? null : { line: line.id, cell: cell + 1 };
    case 'ArrowLeft':
      return mod || cell === 0 ? null : { line: line.id, cell: cell - 1 };
    case 'Home':
      return to({ line: mod ? lines[0].id : line.id, cell: 0 });
    case 'End': {
      const l = mod ? lines[lines.length - 1] : line;
      return to({ line: l.id, cell: l.cells - 1 });
    }
  }
  return null;
}

/** The same among cards that stand in lines of `per` (ui/Gallery): the card a
 *  key goes to, itself at an edge; null for a key that moves nothing. Down from
 *  over the end of a last line that is not full goes to its last card. */
export function besideIn(at: number, per: number, count: number, key: string, mod: boolean): number | null {
  const first = at - (at % per);
  switch (key) {
    case 'ArrowRight':
      return mod ? null : Math.min(at + 1, count - 1);
    case 'ArrowLeft':
      return mod ? null : Math.max(at - 1, 0);
    case 'ArrowDown':
      return mod ? null : first + per >= count ? at : Math.min(at + per, count - 1);
    case 'ArrowUp':
      return mod ? null : at < per ? at : at - per;
    case 'Home':
      return mod ? 0 : first;
    case 'End':
      return mod ? count - 1 : Math.min(first + per, count) - 1;
  }
  return null;
}

/** The cell a line has in that column: its last one when it has fewer. */
export const cellOn = (line: Line, cell: number): number => Math.min(cell, line.cells - 1);

export type Block<R> = {
  id: number;
  rows: readonly R[];
  /** Just cut from a block that may be on the screen: draw it at once. */
  cut?: boolean;
};

/** Rows in blocks of about `size`, so what is out of sight can be left out
 *  whole. A row that did not move stays in the block it was in (`before`):
 *  were blocks cut by count alone, a row added at the top would push one row
 *  of every block into the next, which draws it anew and throws away an editor
 *  open in it. New and moved rows join a block beside them while it has room.
 *  No block holds more than twice the size; one that would is cut up, and the
 *  piece with a row in use stays the block it was (`inUse`: their keys, the
 *  one that matters most first). */
export function blocks<R>(rows: readonly R[], size: number, rowKey: (r: R) => string, before: readonly Block<R>[] = [], inUse: readonly string[] = []): Block<R>[] {
  const place = new Map<string, { at: number; block: number }>();
  for (const b of before) for (const r of b.rows) place.set(rowKey(r), { at: place.size, block: b.id });
  const was = rows.map((r) => place.get(rowKey(r)));
  const still = unmoved(was.map((p) => p?.at));

  // Runs: the rows of an old block with what now stands between them, and the
  // loose rows between two blocks.
  const runs: { id: number | null; rows: R[] }[] = [];
  let loose: R[] = [];
  rows.forEach((r, i) => {
    if (!still.has(i)) return void loose.push(r);
    const id = was[i]!.block;
    const last = runs[runs.length - 1];
    if (last?.id === id) {
      // One at a time: a hundred thousand arguments break the call.
      for (const l of loose) last.rows.push(l);
      last.rows.push(r);
    } else {
      if (loose.length) runs.push({ id: null, rows: loose });
      runs.push({ id, rows: [r] });
    }
    loose = [];
  });
  if (loose.length) runs.push({ id: null, rows: loose });

  let fresh = before.reduce((n, b) => Math.max(n, b.id + 1), 0);
  const most = 2 * size;
  const out: { id: number; rows: R[]; cut?: boolean }[] = [];
  runs.forEach((run, i) => {
    const last = out[out.length - 1];
    const next = runs[i + 1];
    if (run.id === null) {
      const fits = (b?: { rows: R[] }) => !!b && b.rows.length + run.rows.length <= most;
      // Of two rows that changed places either may count as the one that
      // moved: back to the block it was in, when that is the next one.
      const home = !!next && run.rows.some((r) => place.get(rowKey(r))?.block === next.id);
      if (fits(last) && !(home && fits(next))) return void last.rows.push(...run.rows);
      if (fits(next)) return void next.rows.unshift(...run.rows);
    } else if (run.rows.length <= most) return void out.push({ id: run.id, rows: run.rows });
    const pieces: R[][] = [];
    for (let k = 0; k < run.rows.length; k += size) pieces.push(run.rows.slice(k, k + size));
    const holding = inUse.map((key) => pieces.findIndex((piece) => piece.some((r) => rowKey(r) === key))).find((k) => k >= 0) ?? 0;
    pieces.forEach((piece, k) => out.push(run.id === null ? { id: fresh++, rows: piece } : { id: k === holding ? run.id : fresh++, rows: piece, cut: true }));
  });
  return out;
}

/** The indexes of the most rows that still stand in the order they had: the
 *  longest rising run of old places, new rows (undefined) left out. One row
 *  dragged elsewhere is then the one that moved, not all the rows it passed. */
function unmoved(at: readonly (number | undefined)[]): Set<number> {
  const ends: number[] = []; // ends[n]: where the best run of n + 1 rows ends
  const prev: number[] = [];
  at.forEach((a, i) => {
    if (a === undefined) return;
    let lo = 0;
    let hi = ends.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (at[ends[mid]]! < a) lo = mid + 1;
      else hi = mid;
    }
    prev[i] = lo > 0 ? ends[lo - 1] : -1;
    ends[lo] = i;
  });
  const out = new Set<number>();
  for (let i = ends[ends.length - 1] ?? -1; i >= 0; i = prev[i]) out.add(i);
  return out;
}

/** Properties two side by side for a phone's row, a long one alone (4A). */
export function pairs<C>(cells: readonly C[], long: (c: C) => boolean): C[][] {
  const out: C[][] = [];
  let open: C[] | null = null;
  for (const c of cells) {
    if (long(c)) {
      out.push([c]);
      open = null;
    } else if (open) {
      open.push(c);
      open = null;
    } else {
      open = [c];
      out.push(open);
    }
  }
  return out;
}
