// Where a dragged table row lands, as pure rules (spec 022, research R1 and
// R5; spec 024 for groups). The gesture is each frontend's own (rowDrag.ts
// here); which gap means which place is one answer, so both import this
// (spec 035, R1). Checked by web/scripts/check-rowdrag.mjs.

/** A row as the table draws it: its page id, its parent (the database for a
 *  top-level row, another row for a sub-item in a tree) and its depth. */
export interface DrawnRow {
  id: string;
  parentId: string | null;
  depth?: number;
}

/** Where a row goes, as the server takes it. */
export interface RowSpot {
  anchor: string;
  side: 'after' | 'before';
}

/** Which gap between the rows is nearest to y: 0 is above the first row, n
 *  below the last. One gap per boundary, decided at each row's middle, so the
 *  line cannot flicker between two spots for the same pointer (the #809
 *  lesson). */
export function rowGap(rowRects: readonly { top: number; bottom: number }[], y: number): number {
  let gap = 0;
  for (const r of rowRects) if (y >= (r.top + r.bottom) / 2) gap++;
  return gap;
}

/** The y of the line for a gap: the top of the first row, else the bottom of
 *  the row above the gap. */
export function gapLineY(rowRects: readonly { top: number; bottom: number }[], gap: number): number | null {
  if (rowRects.length === 0) return null;
  if (gap <= 0) return rowRects[0].top;
  return rowRects[Math.min(gap, rowRects.length) - 1].bottom;
}

/** The sibling of `dragId`'s level that `row` sits under (or is), walking up
 *  the drawn tree; null when `row` is outside that parent. */
function atLevel(byId: Map<string, DrawnRow>, row: DrawnRow | undefined, parent: string | null): DrawnRow | null {
  let r = row;
  const seen = new Set<string>();
  while (r && !seen.has(r.id)) {
    if ((r.parentId ?? null) === parent) return r;
    seen.add(r.id);
    r = r.parentId ? byId.get(r.parentId) : undefined;
  }
  return null;
}

/** The spot gap `gap` names for the dragged row, or null when a drop there
 *  does nothing: the row would stay where it is, or the gap is not among its
 *  siblings. In a tree a row moves only among the rows of its own parent, at
 *  its own depth (R5); a move to another parent is "Move to", not a drag. */
export function rowSpot(rows: readonly DrawnRow[], dragId: string, gap: number): RowSpot | null {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const dragged = byId.get(dragId);
  if (!dragged) return null;
  const parent = dragged.parentId ?? null;
  const above = gap > 0 ? rows[gap - 1] : undefined;
  const below = gap < rows.length ? rows[gap] : undefined;

  let spot: RowSpot | null = null;
  if (below && (below.parentId ?? null) === parent) {
    // The row below is a sibling: just before it.
    spot = { anchor: below.id, side: 'before' };
  } else {
    // The row above, or the sibling it hangs under (the gap after a
    // sibling's last sub-item is after that sibling).
    const a = atLevel(byId, above, parent);
    // Only at the end of this parent's rows: when the row below still hangs
    // under a sibling, the gap is among that sibling's sub-items, a deeper
    // level, and offers nothing.
    if (a && !(below && atLevel(byId, below, parent))) {
      spot = { anchor: a.id, side: 'after' };
    }
  }
  if (!spot || spot.anchor === dragId) return null;

  // Where it is already: just after the sibling before it, or just before
  // the sibling after it.
  const siblings = rows.filter((r) => (r.parentId ?? null) === parent).map((r) => r.id);
  const i = siblings.indexOf(dragId);
  if (spot.side === 'before' && siblings[i + 1] === spot.anchor) return null;
  if (spot.side === 'after' && siblings[i - 1] === spot.anchor) return null;
  return spot;
}

/** One group of a grouped table (spec 024) as the drag reads it: its key and
 *  its rows as drawn under its header, in order (none while folded). */
export interface DrawnGroup {
  key: string;
  rows: readonly DrawnRow[];
}

/** Which group's box y falls in: the first whose bottom is below y, the last
 *  past them all; -1 without groups. The boxes touch (one tbody after the
 *  other), so every y names exactly one group. */
export function groupAt(boxes: readonly { top: number; bottom: number }[], y: number): number {
  for (let i = 0; i < boxes.length; i++) if (y < boxes[i].bottom) return i;
  return boxes.length - 1;
}

/** The spot gap `gap` names in another group's rows for a top-level row
 *  dragged in from elsewhere. The dragged row may be drawn there too (a row
 *  with several values is in each of its groups): it and its sub-items are
 *  passed over, as the gap after a sibling's sub-items is after the sibling.
 *  Null when the gap is inside another row's sub-items (as rowSpot: the line
 *  there would name a place the row cannot take, code review), or when the
 *  group has no other row. */
export function spotAmong(rows: readonly DrawnRow[], dragId: string, gap: number): RowSpot | null {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const top = (r: DrawnRow) => atLevel(byId, r, null);
  for (let i = Math.max(0, gap); i < rows.length; i++) {
    const t = top(rows[i]);
    if (!t || t.id === dragId) continue;
    // A top-level row below: just before it. A sub-item of another row:
    // the gap is inside that row's tree, no place for this row.
    return t === rows[i] ? { anchor: t.id, side: 'before' } : null;
  }
  for (let i = Math.min(gap, rows.length) - 1; i >= 0; i--) {
    const t = top(rows[i]);
    if (t && t.id !== dragId) return { anchor: t.id, side: 'after' };
  }
  return null;
}

/** Where a drop in a grouped table goes: within the row's own group, a move
 *  as in a flat table (null where it would not move); into another group,
 *  that group and the spot among its rows (spot null: an empty or folded
 *  group, the value alone). Null where nothing would happen. */
export function groupDrop(
  groups: readonly DrawnGroup[],
  dragId: string,
  from: string,
  to: number,
  gap: number,
): { spot: RowSpot | null; group: string } | null {
  const g = groups[to];
  if (!g) return null;
  if (g.key === from) {
    const spot = rowSpot(g.rows, dragId, gap);
    return spot ? { spot, group: g.key } : null;
  }
  const spot = spotAmong(g.rows, dragId, gap);
  // No spot in a group with rows of its own: the gap offers nothing. In a
  // group without (empty, folded, or only the dragged row's copy) the drop
  // writes the value alone.
  const others = g.rows.some((r) => r.id !== dragId && (r.parentId ?? null) === null);
  if (!spot && others) return null;
  return { spot, group: g.key };
}

/** The list with row `id` moved to `spot`, as the table shows it at once
 *  while the server saves the move. An unknown id or anchor changes nothing. */
export function applySpot<T extends { id: string }>(list: readonly T[], id: string, spot: RowSpot): T[] {
  const moving = list.find((r) => r.id === id);
  if (!moving || id === spot.anchor) return [...list];
  const rest = list.filter((r) => r.id !== id);
  const at = rest.findIndex((r) => r.id === spot.anchor);
  if (at < 0) return [...list];
  rest.splice(spot.side === 'after' ? at + 1 : at, 0, moving);
  return rest;
}

/** The spot one place up (delta -1) or down (+1) among the row's siblings,
 *  for the keyboard (mod+shift+↑/↓, R7); null at either end. */
export function rowStep(rows: readonly DrawnRow[], id: string, delta: -1 | 1): RowSpot | null {
  const row = rows.find((r) => r.id === id);
  if (!row) return null;
  const parent = row.parentId ?? null;
  const siblings = rows.filter((r) => (r.parentId ?? null) === parent).map((r) => r.id);
  const i = siblings.indexOf(id);
  const next = siblings[i + delta];
  if (!next) return null;
  return delta < 0 ? { anchor: next, side: 'before' } : { anchor: next, side: 'after' };
}
