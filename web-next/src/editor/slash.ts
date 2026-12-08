// When the slash menu is open, and on what (spec 033, T035): a "/" typed at
// the start of a block or after a space opens it, the letters after it filter
// it, and a space or a second "/" closes it. Kept apart from the editor so
// check-editor.mjs can test it without a browser.
//
// The letters may be any language's (Unicode letters and digits): the menu
// filters on the reader's own words for the blocks as well as the English.

const QUERY = /(?:^|\s)\/([\p{L}\p{N}-]{0,24})$/u;

/** What was typed after the slash, or null when the menu should be closed.
 *  `before` is the block's text from its start to the caret. */
export function slashQuery(before: string): string | null {
  const m = QUERY.exec(before);
  return m ? m[1] : null;
}
