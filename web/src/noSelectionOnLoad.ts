// A page does not open with a block already chosen (#532).
//
// When a document's content arrives, ProseMirror gives it a selection at the
// start. If the first place it can put one is a block without text (an
// embedded database, an image, a divider), that selection is the whole block:
// it is drawn as chosen before anyone has touched the page, and a stray
// Backspace or Delete then removes it. Until the person first presses a key,
// clicks or taps in the editor, such a selection is moved to the first line
// with text instead. After that, choosing a block is something they did, and
// it is left alone.
//
// Moved, not cleared: a ProseMirror document always has a selection. Nothing is
// focused and nothing scrolls; the caret is only where a click would put it.

/** The few things this needs from BlockNote's editor. */
export interface SelectionEditor {
  prosemirrorView?: { state: { selection: object } };
  domElement?: { ownerDocument: Pick<Document, 'addEventListener' | 'removeEventListener'>; contains(n: Node | null): boolean } | null;
  document: { id: string; content?: unknown }[];
  onSelectionChange(cb: () => void, includeRemote?: boolean): () => void;
  setTextCursorPosition(id: string, place: 'start' | 'end'): void;
}

/** True for a selection of a whole block: ProseMirror's NodeSelection, the
 *  one selection that carries the node it chose. */
export function choosesWholeBlock(selection: object): boolean {
  return 'node' in selection && (selection as { node?: unknown }).node != null;
}

/** The first top-level block a caret can stand in: one with inline content.
 *  BlockNote keeps an empty paragraph after a last block without text, so a
 *  document of blocks has one. */
export function firstTextBlock(blocks: { id: string; content?: unknown }[]): string | null {
  return blocks.find((b) => Array.isArray(b.content))?.id ?? null;
}

/** Watches the editor until the first key, click or tap in it; returns
 *  the clean-up. */
export function noSelectionOnLoad(editor: SelectionEditor): () => void {
  let done = false;
  const settle = () => {
    if (done) return;
    const sel = editor.prosemirrorView?.state.selection;
    if (!sel || !choosesWholeBlock(sel)) return;
    const id = firstTextBlock(editor.document);
    if (id) editor.setTextCursorPosition(id, 'start');
  };
  // Remote changes too: the content a Yjs sync delivers is a remote
  // transaction, and BlockNote leaves those out unless asked.
  const off = editor.onSelectionChange(settle, true);
  settle();
  // Listened for on the whole document, because the editor's element may not
  // be mounted yet when this starts; but only a key or click inside the
  // editor counts. A shortcut or a click in the sidebar while the content is
  // still arriving is not a choice of block, and must not end the watch.
  const root = editor.domElement?.ownerDocument ?? (typeof document === 'undefined' ? null : document);
  const stop = (e: Event) => {
    const el = editor.domElement;
    if (!el || el.contains(e.target as Node | null)) done = true;
  };
  // Capture: the person's act counts before the editor handles it, so the
  // block they click to choose stays chosen.
  for (const type of ['pointerdown', 'keydown'] as const) root?.addEventListener(type, stop, true);
  return () => {
    off();
    for (const type of ['pointerdown', 'keydown'] as const) root?.removeEventListener(type, stop, true);
  };
}
