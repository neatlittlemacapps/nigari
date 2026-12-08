import { useCallback, useEffect, useRef, type ReactNode } from 'react';
import type { NodeEntry } from 'platejs';
import type { PlateEditor } from 'platejs/react';
import type { RenderLeafProps } from 'slate-react';
import { CursorEditor, type CursorState } from '@slate-yjs/core';
import { getCursorRange, getRemoteCaretsOnLeaf, getRemoteCursorsOnLeaf, type TextWithRemoteCursors } from '@slate-yjs/react';
import { RemoteCaret, RemoteSelection } from '../ui/RemoteCursor';
import { toneFor } from '../ui/Avatar';
import type { CursorData } from './yjs';

// Other people's selections and carets (spec 033, T038), as decorations on
// the text they cover.
//
// slate-yjs's own hook (useDecorateRemoteCursors) is not used: it reads the
// editor from slate-react's context, and Plate 53 draws its editor inside a
// context of its own, so the hook throws ("must be used inside <Slate>").
// This is that hook on Plate's editor: the same decorations, under the same
// keys, so slate-yjs's leaf helpers read them.

const SELECTION = 'remote-cursor-';
const CARET = 'remote-caret-';

/** A decorate function for the editor's content: stable, so Plate does not
 *  redraw on every render; the editor is told to decorate again when someone
 *  else's cursor moves. */
export function useRemoteCursors(editor: PlateEditor) {
  const cursors = useRef<Record<string, CursorState<CursorData>>>({});
  useEffect(() => {
    const ed = editor as unknown as CursorEditor<CursorData>;
    const update = () => {
      cursors.current = CursorEditor.cursorStates(ed);
      editor.api.redecorate();
    };
    CursorEditor.on(ed, 'change', update);
    update();
    return () => CursorEditor.off(ed, 'change', update);
  }, [editor]);

  return useCallback(
    ({ entry }: { entry: NodeEntry }) => {
      // Decorations for the whole document, once, at its root.
      if (entry[1].length !== 0) return [];
      const ed = editor as unknown as CursorEditor<CursorData>;
      return Object.entries(cursors.current).flatMap(([clientId, state]) => {
        const range = getCursorRange(ed, state);
        if (!range) return [];
        const caret = { ...range, anchor: range.focus, [CARET + clientId]: state };
        if (range.anchor.offset === range.focus.offset && JSON.stringify(range.anchor.path) === JSON.stringify(range.focus.path)) return [caret];
        return [{ ...range, [SELECTION + clientId]: state }, caret];
      });
    },
    [editor],
  );
}

/** The text's leaves, with other people's selections and carets on them. */
export function renderLeaf({ attributes, children, leaf }: RenderLeafProps) {
  const text = leaf as TextWithRemoteCursors<CursorData>;
  let out: ReactNode = children;
  for (const c of getRemoteCursorsOnLeaf<CursorData, typeof text>(text)) {
    if (c.data) out = <RemoteSelection tone={toneFor(c.data.id)}>{out}</RemoteSelection>;
  }
  for (const c of getRemoteCaretsOnLeaf<CursorData, typeof text>(text)) {
    if (!c.data) continue;
    const caret = <RemoteCaret key={c.clientId} name={c.data.name} tone={toneFor(c.data.id)} />;
    out = c.isBackward ? (
      <>
        {caret}
        {out}
      </>
    ) : (
      <>
        {out}
        {caret}
      </>
    );
  }
  return <span {...attributes}>{out}</span>;
}
