// Whether the editor's autosave may store a document (#1384). A pure module
// so the rule has a check (scripts/check-storeguard.mjs). The new editor
// keeps the same rule in web-next/src/editor/body.ts (#1382).

/** A BlockNote document counts as "empty" when it is a single empty
 *  paragraph: what a failed or missing seed leaves. */
export function isEffectivelyEmpty(doc: unknown[]): boolean {
  if (!Array.isArray(doc) || doc.length === 0) return true;
  if (doc.length > 1) return false;
  const b = doc[0] as { type?: string; content?: unknown[] };
  return b?.type === 'paragraph' && (!b.content || b.content.length === 0);
}

/** Never an empty copy over a page that had content: the editor never showed
 *  that content, so storing the empty copy would wipe the page. Once the
 *  editor has shown content (`shown`: the seed or the shared document put it
 *  there), an empty document is a person emptying the page, and it is
 *  stored. Before #1384 it never was: the page kept its old blocks in the
 *  store, so search, export and agents still saw them, and a reload brought
 *  them back. */
export function mayStore(doc: unknown[], hadContent: boolean, shown: boolean): boolean {
  return !hadContent || shown || !isEffectivelyEmpty(doc);
}
