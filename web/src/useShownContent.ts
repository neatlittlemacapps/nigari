import { useCallback, useEffect, useRef } from 'react';
import type * as Y from 'yjs';
import { isEffectivelyEmpty } from './storeGuard';

// Whether the editor has shown the page's content (#1384): only then is an
// empty document a person emptying the page, and stored (storeGuard.ts).
// Content is shown when the synced shared document already holds it (a page
// opened before: no seed), when the seed puts it there (call `noteShown`
// after seeding), or when another tab's change brings it. Local typing does
// not count: an empty copy typed into and cleared again would otherwise wipe
// the page (the same rule as web-next's, found by the review of #1382).
//
// Kept out of Editor.tsx, which is over 1,400 lines (rules/frontend.md).
export function useShownContent(editor: { document: unknown[] }, doc: Y.Doc) {
  const shown = useRef(false);
  const noteShown = useCallback(() => {
    if (!shown.current && !isEffectivelyEmpty(editor.document)) shown.current = true;
  }, [editor]);
  useEffect(() => {
    // The editor mounts after the initial sync, so a page whose shared
    // document already exists is in the editor now. The first version
    // listened for remote updates only and missed it: the initial sync is
    // over before this listener exists (found by the review of #1384).
    noteShown();
    // 'update' comes after the transaction's observers, so a change from
    // another tab is already in the editor here.
    const onUpdate = (_u: Uint8Array, origin: unknown) => {
      if (origin === 'remote') noteShown();
    };
    doc.on('update', onUpdate);
    return () => doc.off('update', onUpdate);
  }, [doc, noteShown]);
  return { shown, noteShown };
}
