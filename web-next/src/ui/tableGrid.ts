// How the arrow keys move in ui/Table (spec 035, T007): the grid pattern of
// the ARIA practices, as pure rules so check-table.mjs can hold them without a
// browser. A line is anything the table draws across its width: a group's
// header, the headings, a row, a foot.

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

/** The cell a line has in that column: its last one when it has fewer. */
export const cellOn = (line: Line, cell: number): number => Math.min(cell, line.cells - 1);

/** Rows in blocks of `size`, so what is out of sight can be left out whole. */
export function blocks<R>(rows: readonly R[], size: number): (readonly R[])[] {
  const out: (readonly R[])[] = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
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
