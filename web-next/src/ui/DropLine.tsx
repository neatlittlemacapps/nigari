import { cva } from 'class-variance-authority';

// Where a dragged block will land (spec 033, T062; mockup C4): one line in
// the focus colour, 2px (web/'s line, owner 2026-11-20, "All ok"), at one
// edge of the box it stands in. The box decides where that is: it is drawn
// inside a positioned box (a block's wrapper, a column), so it follows the
// page as it scrolls or reflows with no position of its own to keep up to
// date. Seen, not read: the drag is the pointer's, and the drop itself says
// what changed.
//
// Owns its look: no className or style from where it is used.

const line = cva('pointer-events-none absolute rounded-full bg-focus', {
  variants: {
    edge: {
      top: 'inset-x-0 top-0 h-editor-drop-line-width',
      bottom: 'inset-x-0 bottom-0 h-editor-drop-line-width',
      left: 'inset-y-0 left-0 w-editor-drop-line-width',
      right: 'inset-y-0 right-0 w-editor-drop-line-width',
    },
  },
});

export type DropEdge = 'top' | 'bottom' | 'left' | 'right';

export function DropLine({ edge }: { edge: DropEdge }) {
  return <div aria-hidden="true" data-drop-line={edge} className={line({ edge })} />;
}
