import { createContext } from 'react';

// What the editor's blocks know of the page's comments (spec 033 slice 6):
// how many open ones each block has, for its mark (mockup C3), which block
// the panel is on now, tinted like its group (C4), and the way to open the
// panel at a block, for the mark and the block menu's Comment. The page
// screen owns the comments; the editor only shows them on its blocks.

export type CommentMarks = {
  /** Open comments per block id. */
  counts: ReadonlyMap<string, number>;
  /** The block the panel's box is on, or null. */
  focus: string | null;
  open: (blockId: string) => void;
};

export const CommentsContext = createContext<CommentMarks | null>(null);
