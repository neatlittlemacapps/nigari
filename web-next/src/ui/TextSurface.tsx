import { forwardRef } from 'react';
import { PlateContent, type PlateContentProps } from 'platejs/react';

// The text you write in (spec 033, T034): Plate's editable area with the
// page's text look. The page itself is the editing surface, so it shows no
// focus ring of its own (the caret is the focus), and it keeps room under the
// last line so the last block is never typed at the very bottom edge.
//
// Owns its look: no className or style from where it is used. Its blocks are
// drawn by the editor's own renderers (editor/nodes.tsx).

export type TextSurfaceProps = Omit<PlateContentProps, 'className' | 'style'> & {
  /** What the text is, read out: "Page text". */
  'aria-label': string;
};

export const TextSurface = forwardRef<HTMLDivElement, TextSurfaceProps>(function TextSurface(props, ref) {
  return <PlateContent ref={ref} {...props} className="pb-600 font-sans text-text-default outline-none" />;
});
