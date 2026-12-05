import { useEffect } from 'react';
import { blockToNode, nodeToBlock, type BlockNoteEditor } from '@blocknote/core';
import type { NigariProvider } from './collab';
import { planOutsideWrite, type OutsideBlock } from './outsideWrite';
import { api } from './api';

// The open editor's half of spec 030 (#26): when the server picks this editor
// to apply an outside write, change the live document here, and answer.
// What to change is decided in outsideWrite.ts; this only carries it out.
//
// Kept out of Editor.tsx, which is over 1,400 lines (frontend rules).

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyEditor = BlockNoteEditor<any, any, any>;

/** A block as the editor itself would write it: every default prop filled in.
 *  The stored body of a page an agent wrote in Markdown lacks the defaults the
 *  editor adds, and without this the same paragraph would differ from itself
 *  and be matched as a change. */
function normalize(editor: AnyEditor, blocks: unknown[]): OutsideBlock[] {
  const schema = editor.pmSchema;
  return blocks.map((b) => {
    const node = blockToNode(b as never, schema, editor.schema.styleSchema);
    const full = nodeToBlock(
      node,
      schema,
      editor.schema.blockSchema,
      editor.schema.inlineContentSchema,
      editor.schema.styleSchema,
    ) as OutsideBlock;
    // blockToNode invents an id where the stored block had none; that one
    // matches nothing, and would hide the content match.
    if (!(b as OutsideBlock).id) delete full.id;
    return full;
  });
}

// Not crypto.randomUUID: it exists only in a secure context, and nigari is
// often reached over plain HTTP on a home network, where every append would
// fail to apply and reload everyone (columnEnter.ts has the same reason).
const newId = () =>
  [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');

export function useOutsideWrites(editor: AnyEditor, provider: NigariProvider) {
  useEffect(() => {
    provider.onOutside = (gen, beforeRaw, afterRaw) => {
      let ok = true;
      try {
        const before = normalize(editor, beforeRaw);
        const after = normalize(editor, afterRaw);
        const live = editor.document as OutsideBlock[];
        const plan = planOutsideWrite(before, after, live, newId);
        if (plan.conflict) {
          // Someone typed in a block the write changes. The write wins there,
          // so their text goes into the page history first (research R7),
          // through the door that only ever keeps and never writes.
          void api
            .updatePage(provider.pageId, { content: live }, { materialize: true, gen: provider.gen, replaced: true })
            .catch(() => {
              /* refused by design (409): the copy is kept, not written */
            });
        }
        // One transaction, outside the undo history: undo in this editor must
        // take back what its person did, never the agent's write (FR-004).
        // y-prosemirror skips it in its undo manager (captureTransaction) and
        // stops capturing first, so it does not merge with their last step.
        editor.transact((tr) => {
          tr.setMeta('addToHistory', false);
          for (const step of plan.steps) {
            if (step.kind === 'remove') {
              editor.removeBlocks([step.id]);
            } else if (step.kind === 'replace') {
              editor.updateBlock(step.id, step.block as never);
            } else if (step.after) {
              editor.insertBlocks([step.block as never], step.after, 'after');
            } else if (step.before) {
              editor.insertBlocks([step.block as never], step.before, 'before');
            } else {
              // An empty document still holds one empty block to anchor to.
              const last = editor.document[editor.document.length - 1];
              editor.insertBlocks([step.block as never], last.id, 'after');
            }
          }
        });
      } catch (e) {
        console.error('nigari: could not apply an outside write', e);
        ok = false;
      }
      provider.answerOutside(gen, ok);
    };
    return () => {
      provider.onOutside = null;
    };
  }, [editor, provider]);
}
