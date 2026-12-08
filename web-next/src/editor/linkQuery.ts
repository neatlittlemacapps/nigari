// When the page-link menu is open (spec 033, T053): "[[" typed anywhere in a
// text opens it, as in web/, and what follows filters the pages by title. A
// bracket or a line break closes it; so does "]]", which a person who wanted
// literal brackets types on. Kept apart from the editor so check-editor.mjs
// can test it without a browser.
//
// Spaces are allowed, unlike the slash menu's query: page titles have them.

const QUERY = /\[\[([^[\]\n]{0,60})$/u;

/** What was typed after "[[", or null when the menu should be closed.
 *  `before` is the block's text from its start to the caret. */
export function linkQuery(before: string): string | null {
  const m = QUERY.exec(before);
  return m ? m[1] : null;
}
