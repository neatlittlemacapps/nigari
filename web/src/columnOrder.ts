// A table view's column order, the rules alone (spec 012, research R2): what is
// drawn, and where a column goes. No React, so web-next draws the same order
// (spec 035, R1); the gesture that drags a heading is columnDrag.ts.

/** The ids a view draws, in order: those of colOrder that still exist and are
 *  not hidden, in that order, then every other visible property in schema
 *  order. A property added after the order was set lands at the end, as it
 *  does without an order; a deleted one is skipped, not an error. */
export function orderedColumns(
  schemaIds: readonly string[],
  colOrder: readonly string[] | undefined,
  hidden: ReadonlySet<string> | readonly string[] = [],
): string[] {
  const hide = hidden instanceof Set ? hidden : new Set(hidden as readonly string[]);
  return fullOrder(schemaIds, colOrder).filter((id) => !hide.has(id));
}

/** Every property id in the view's order, hidden ones included: the stored
 *  order first (existing ids only, each once), then the rest in schema order. */
export function fullOrder(schemaIds: readonly string[], colOrder: readonly string[] | undefined): string[] {
  const exists = new Set(schemaIds);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of colOrder ?? []) {
    if (exists.has(id) && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  for (const id of schemaIds) if (!seen.has(id)) out.push(id);
  return out;
}

/** The colOrder to store after the visible columns were rearranged into
 *  `visible`. The visible ids fill the slots visible ids held in the full
 *  order, so a hidden property keeps its place and comes back there when it
 *  is shown again. */
export function storedOrder(
  schemaIds: readonly string[],
  colOrder: readonly string[] | undefined,
  visible: readonly string[],
): string[] {
  const shown = new Set(visible);
  const queue = [...visible];
  return fullOrder(schemaIds, colOrder).map((id) => (shown.has(id) ? queue.shift()! : id));
}

/** Which gap between the property headers is nearest to x: 0 is before the
 *  first property (just after the title), n after the last. A gap at a
 *  header's middle or beyond goes to the right of it. */
export function gapIndex(headerRects: readonly { left: number; right: number }[], x: number): number {
  let gap = 0;
  for (const r of headerRects) if (x >= (r.left + r.right) / 2) gap++;
  return gap;
}

/** The order with `id` put into gap `gap` of the order it is in now. A gap on
 *  either side of the column itself changes nothing. */
export function moveToGap(order: readonly string[], id: string, gap: number): string[] {
  const from = order.indexOf(id);
  if (from < 0) return [...order];
  const to = Math.max(0, Math.min(order.length, gap));
  const rest = order.filter((x) => x !== id);
  rest.splice(to > from ? to - 1 : to, 0, id);
  return rest;
}

/** The order with `id` moved by `delta` places, held at both ends: Move left
 *  and Move right in the header's menu. */
export function moveColumn(order: readonly string[], id: string, delta: number): string[] {
  const from = order.indexOf(id);
  if (from < 0) return [...order];
  const to = Math.max(0, Math.min(order.length - 1, from + delta));
  const rest = order.filter((x) => x !== id);
  rest.splice(to, 0, id);
  return rest;
}
