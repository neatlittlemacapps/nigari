import * as Y from 'yjs';
import { createSlatePlugin, type Value } from 'platejs';
import { YjsEditor, slateNodesToInsertDelta, withCursors, withYHistory, withYjs } from '@slate-yjs/core';
import type { Operation } from 'slate';
import type { NigariProvider } from '../collab/provider';

// The editor's side of collaboration (spec 033, research R6): slate-yjs binds
// the editor to the live document that nigari's own provider carries.
//
// Plate's ready-made plugin (@platejs/yjs) is not used, though R6 named it.
// It imports the Hocuspocus, WebRTC and IndexedDB clients at its top level to
// offer them as providers, so all three would ship in the editor's chunk for
// a socket nigari never opens to them (one binary, one server). What it does
// for a custom provider is this file: slate-yjs's withYjs, withCursors and
// withYHistory, then the seed and connect below (docs/decisions.md).

/** The shared type the editor reads and writes: the one Plate's plugin and
 *  slate-yjs use by default, so a document is readable by either. */
export function sharedRoot(doc: Y.Doc): Y.XmlText {
  return doc.get('content', Y.XmlText);
}

/** Who this browser is, as other people's editors draw its cursor and its
 *  avatar in the header: the presence and the cursor are one awareness entry
 *  (field `data`), so the two cannot disagree. The tone comes from the id
 *  (Avatar's toneFor), not from the account's own colour, which no token can
 *  name. */
export type CursorData = { id: string; name: string; avatar: string };

/** A plugin binding the editor to one provider's document. A new provider (a
 *  remount after the document was replaced) gets a new editor and plugin. */
export function yjsPlugin(provider: NigariProvider, me: CursorData) {
  return createSlatePlugin({
    key: 'nigariYjs',
    plugins: [yjsRecorder],
    extendEditor: ({ editor }) => {
      // autoConnect false: connect() below runs once the seed, if any, is in
      // the shared document, so the editor's first value is the page.
      const e = withYjs(editor as never, sharedRoot(provider.doc), { autoConnect: false });
      // withYjs records each change in its own apply, which Plate puts
      // outside every plugin's: before Plate's id step (withNodeId) gives a
      // split-off block its new id and takes the `_id` mark off an inserted
      // one. The shared document then had the block's old id on the new
      // block and an `_id` field, while the editor had the right ids; the
      // next open read the shared document, and its first save stored every
      // id one block down (#1364). yjsRecorder records the change as the
      // editor applies it instead, so this one records nothing.
      const y = e as unknown as YjsEditor;
      RECORD.set(y, y.storeLocalChange.bind(y));
      y.storeLocalChange = () => undefined;
      return withYHistory(withCursors(e, provider.awareness, { data: me })) as unknown as typeof editor;
    },
  });
}

const RECORD = new WeakMap<object, (op: Operation) => void>();

/** Records a local change for the shared document as Slate applies it, after
 *  every other plugin has changed it. Plate wraps the plugins' applies in
 *  priority order, the first one innermost, so the highest priority short of
 *  Plate's root plugin (10000) puts this one under every plugin's, a later
 *  one's too: one that changed an operation inside it would again change
 *  the editor and not the shared document. */
const yjsRecorder = createSlatePlugin({ key: 'nigariYjsRecorder', priority: 9999 }).overrideEditor(
  ({ editor, tf: { apply } }) => ({
    transforms: {
      apply(op) {
        const record = RECORD.get(editor);
        const e = editor as unknown as YjsEditor;
        if (record && YjsEditor.connected(e) && YjsEditor.isLocal(e)) record(op as Operation);
        apply(op);
      },
    },
  }),
);

/** An empty page has one empty paragraph: Slate needs a block to put the
 *  cursor in. */
export function emptyValue(id: string): Value {
  return [{ type: 'p', id, children: [{ text: '' }] }];
}

/** Seeds a document the server said is new from the stored body, once, and
 *  only when the shared document is still empty: a reconnect or a second
 *  tab finds it filled and leaves it alone (web/'s CollabEditor does the
 *  same with BlockNote's fragment). */
export function seed(provider: NigariProvider, blocks: Value) {
  const root = sharedRoot(provider.doc);
  if (root.length > 0) return;
  provider.doc.transact(() => {
    root.applyDelta(slateNodesToInsertDelta(blocks));
  });
}

/** Starts the editor on the shared document (after seed). */
export function connect(editor: unknown) {
  YjsEditor.connect(editor as never);
}

export function disconnect(editor: unknown) {
  try {
    YjsEditor.disconnect(editor as never);
  } catch {
    /* already disconnected: StrictMode's second cleanup */
  }
}
