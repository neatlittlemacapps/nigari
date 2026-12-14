import { useEffect } from 'react';
import type { Value } from 'platejs';
import type { PlateEditor } from 'platejs/react';
import { YHistoryEditor, YjsEditor } from '@slate-yjs/core';
import { planOutsideWrite, type OutsideBlock } from '../../../web/src/outsideWrite';
import { api } from '../api';
import type { NigariProvider } from '../collab/provider';
import { readBody, writeBody } from './body';
import { newId } from './ids';

// The open editor's half of spec 030 in the new editor (web/'s
// useOutsideWrites.ts): when the server picks this editor to apply an
// outside write (an agent's write_content, a REST save, a restore), change
// the live document here and answer. Without it the server waited out its
// 5 s for an answer, then reset the page under the person typing (found by
// the review of slice 2).
//
// What to change is decided by web/src/outsideWrite.ts, imported rather than
// copied: it is pure, works on top-level blocks with an id either way, and
// scripts/check-outside-write.mjs keeps it right for both editors.

/** A stored body's blocks: the server sends the body before and after the
 *  write as stored. null for BlockNote's shape, which this editor never
 *  holds (the page screen refuses it). */
function blocksOf(raw: unknown): OutsideBlock[] | null {
  const body = readBody(raw);
  if (body.shape === 'plate') return body.blocks as OutsideBlock[];
  if (body.shape === 'empty') return [];
  return null;
}

export function useOutsideWrites(editor: PlateEditor, provider: NigariProvider, pageId: string, canEdit: boolean) {
  useEffect(() => {
    // The server only picks an editor whose person may write (canWrite).
    if (!canEdit) return;
    provider.onOutside = (gen, beforeRaw, afterRaw) => {
      let ok = true;
      try {
        const before = blocksOf(beforeRaw);
        const after = blocksOf(afterRaw);
        if (!before || !after) throw new Error('an outside write in the other shape');
        const live = editor.children as OutsideBlock[];
        const plan = planOutsideWrite(before, after, live, newId);
        if (plan.conflict) {
          // Someone typed in a block the write changes. The write wins there,
          // so their text goes into the page history first, through the save
          // that only ever keeps a copy (replaced) and never writes it.
          void api.saveBody(pageId, writeBody(editor.children as Value), provider.gen, true).catch(() => {
            /* refused by design (409): the copy is kept, not written */
          });
        }
        const at = (id: string) => editor.children.findIndex((n) => n.id === id);
        // Outside the undo history: undo here takes back what this person
        // did, never the agent's write (spec 030 FR-004).
        YHistoryEditor.withoutSaving(editor as never, () => {
          editor.tf.withoutNormalizing(() => {
            for (const step of plan.steps) {
              if (step.kind === 'remove') {
                const i = at(step.id);
                if (i >= 0) editor.tf.removeNodes({ at: [i] });
              } else if (step.kind === 'replace') {
                const i = at(step.id);
                if (i < 0) continue;
                editor.tf.removeNodes({ at: [i] });
                editor.tf.insertNodes({ ...step.block, id: step.id } as never, { at: [i] });
              } else {
                const i = step.after ? at(step.after) + 1 : step.before ? at(step.before) : editor.children.length;
                editor.tf.insertNodes(step.block as never, { at: [Math.max(i, 0)] });
              }
            }
          });
        });
        // The change goes out on the socket before the answer, which the
        // server needs in that order (contracts/collab-socket.md).
        YjsEditor.flushLocalChanges(editor as never);
      } catch (e) {
        console.error('nigari: could not apply an outside write', e);
        ok = false;
      }
      // The write is an undo boundary, as in web/: undo takes back the
      // typing since it arrived, not that and the typing before it, which
      // Yjs groups into one step when both fall within its 500 ms (T068).
      // Outside the try: the write is applied and sent by now, and a
      // failure here must not answer that it failed, which would reset the
      // page (found by the review of slice 5).
      try {
        (editor as unknown as YHistoryEditor).undoManager.stopCapturing();
      } catch {
        /* undo keeps its grouping: nothing else depends on it */
      }
      provider.answerOutside(gen, ok);
    };
    return () => {
      provider.onOutside = null;
    };
  }, [editor, provider, pageId, canEdit]);
}
