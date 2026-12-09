// The pure part of the diagram block (spec 033, T052), checked by
// check-editor.mjs.

/** The drawing as an image source. encodeURIComponent rather than base64, as
 *  web/ does: the markup stays readable in devtools. */
export function svgDataURI(svg: string): string {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

/** The drawing's own size, from its viewBox: the stored SVG has no width or
 *  height (web/src/mermaidLoader.ts takes them out), and an <img> of an SVG
 *  without either has no size of its own. Given to the <img> as its width
 *  and height attributes, a diagram shows at its own size and shrinks to a
 *  narrower column, but is never blown up (web/src/blocks.tsx, diagramSize:
 *  a tall narrow flowchart drawn at the column's width ran a screen and a
 *  half down the page). */
export function svgSize(svg: string): { width: number; height: number } | null {
  const m = /viewBox="[-\d.]+ [-\d.]+ ([\d.]+) ([\d.]+)"/.exec(svg);
  if (!m) return null;
  const width = Math.round(Number(m[1]));
  const height = Math.round(Number(m[2]));
  return width > 0 && height > 0 ? { width, height } : null;
}
