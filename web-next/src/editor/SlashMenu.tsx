import { useState, type KeyboardEvent } from 'react';
import type { SlateEditor } from 'platejs';
import { useEditorRef, useEditorSelector } from 'platejs/react';
import { t } from '../i18n';
import { Floating } from '../ui/Floating';
import { OptionList, optionId } from '../ui/OptionList';
import { blockGroups, blockOrder, makeBlock, type BlockKind } from './blocks';
import { slashQuery } from './slash';

// The slash menu (spec 033, T035): "/" at the start of a block or after a
// space lists every block, the letters after it filter, the arrows move,
// Enter or a press picks, Escape closes. The caret stays in the text the
// whole time: the list is announced through aria-activedescendant on the
// editor, not by moving focus into it (useSlashMenu's `editableProps`).

const LIST_ID = 'slash-menu';

/** The text of the caret's block up to the caret, or null when there is no
 *  collapsed caret in a block that takes the menu (a code block does not:
 *  "/" is code there). */
export function textBeforeCaret(editor: SlateEditor): string | null {
  const sel = editor.selection;
  if (!sel || !editor.api.isCollapsed()) return null;
  const entry = editor.api.block();
  if (!entry) return null;
  const [node, path] = entry;
  if (node.type === 'code_line' || node.type === 'code_block') return null;
  return editor.api.string({ anchor: editor.api.start(path)!, focus: sel.anchor });
}

/** The caret's rectangle, or the block's when the caret has none (an empty
 *  block gives a collapsed range no box). */
export function caretRect(editor: SlateEditor): DOMRect | null {
  const range = window.getSelection()?.rangeCount ? window.getSelection()!.getRangeAt(0) : null;
  const rect = range?.getBoundingClientRect();
  if (rect && (rect.width || rect.height)) return rect;
  const entry = editor.api.block();
  if (!entry) return null;
  try {
    return editor.api.toDOMNode(entry[0])?.getBoundingClientRect() ?? null;
  } catch {
    return null;
  }
}

/** The menu's state and the editor's keyboard handling for it. The editor
 *  spreads `editableProps` on its content; `menu` is drawn beside it. */
export function useSlashMenu(enabled: boolean) {
  const editor = useEditorRef();
  const query = useEditorSelector((e) => (enabled ? slashQuery(textBeforeCaret(e) ?? '') : null), [enabled]);
  // Escape closes it until the slash is gone: dismissed holds the query it
  // closed on, and any other text before the caret opens it again.
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [active, setActive] = useState<string | null>(null);

  const open = query !== null && query !== dismissed;
  const groups = blockGroups(query ?? '');
  const order = blockOrder(groups);
  const current = active && order.includes(active) ? active : (order[0] ?? null);

  if (query === null && dismissed !== null) setDismissed(null);

  const pick = (kind: string) => {
    if (query === null) return;
    // Take "/query" out of the text first, then make the block. As a range
    // in the caret's text, not as so many backspaces: a backspace at the
    // start of a block joins it to the one before.
    const sel = editor.selection;
    if (!sel) return;
    const length = query.length + 1;
    if (sel.anchor.offset < length) return;
    editor.tf.delete({ at: { anchor: { path: sel.anchor.path, offset: sel.anchor.offset - length }, focus: sel.anchor } });
    makeBlock(editor, kind as BlockKind);
    setActive(null);
    editor.tf.focus();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (!open) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      setDismissed(query);
      return;
    }
    if (order.length === 0) return;
    const i = current ? order.indexOf(current) : -1;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive(order[(i + step + order.length) % order.length]);
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      if (current) pick(current);
    }
  };

  const menu = (
    <Floating open={open} anchor={() => caretRect(editor)} side="bottom" onDismiss={() => setDismissed(query)}>
      <OptionList
        id={LIST_ID}
        label={t('Blocks')}
        groups={groups}
        active={current}
        onActivate={setActive}
        onPick={pick}
        empty={t('No block matches “{query}”', { query: query ?? '' })}
      />
    </Floating>
  );

  return {
    open,
    menu,
    onKeyDown,
    editableProps: open
      ? {
          'aria-controls': LIST_ID,
          'aria-expanded': true,
          'aria-activedescendant': current ? optionId(LIST_ID, current) : undefined,
        }
      : {},
  };
}
