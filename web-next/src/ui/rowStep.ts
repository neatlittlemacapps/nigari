/** Where an arrow key goes in a grid of `count` things, `row` to a line; null
 *  for any other key. */
export function rowStep(key: string, at: number, count: number, row: number): number | null {
  const to = { ArrowRight: at + 1, ArrowLeft: at - 1, ArrowDown: at + row, ArrowUp: at - row, Home: 0, End: count - 1 }[key];
  return to === undefined ? null : Math.max(0, Math.min(count - 1, to));
}
