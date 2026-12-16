import { useEffect } from 'react';
import { IS_ANDROID, RangeApi, type SlateEditor } from 'platejs';
import { APPLE, keyMove } from './keyMove';

// slate-react reads the browser's selection through a 100 ms throttle, and
// after every render of the editor writes its own selection back into the
// page. A selection made in that gap was put back the moment anything drew
// the editor again (a collaborator's change, the focus state, a resize): the
// words stayed unselected, and Bold tapped next made an empty bold caret at
// the old place instead of bold text (#1405, a test's Shift+Home 101 ms after
// its click). This takes an expanded selection into the editor at once.
//
// Only expanded ones, and not while a pointer is down or a composition runs:
// a drag that selects is still Slate's to throttle (it reads the end on
// mouseup), and a caret that moves while typing, on Android above all, is
// left to Slate's input handling, which defers it on purpose. Not on Android
// at all: its keyboards select a word around a pending change (a suggestion
// taken), and Slate holds such selections back until its diffs are applied;
// taken at once, the diff would land in the wrong place (review). And only
// editable text: a selection in a block's own controls, or in an editor
// nested in the page, is not a place in this one, and Slate refuses it too.
//
// Keys the same (#1406). A selection key Slate leaves to the browser moves the
// selection natively; when a render from the key before it lands in between,
// Slate writes its selection back over the new one before the browser has
// even announced it, so no listener can take it in. Shift+Home 40 ms after
// End lost its selection in 3 of 20 tries on a slowed-down machine. Such keys
// are done here as Slate does its word moves: Selection.modify, the move the
// browser would make, then the result into the editor at once, so a render
// in between writes back the same selection. After Slate's handler (bubble,
// on the document): a key it handled is defaultPrevented and left alone, and
// its flag that scrolls the caret into view after a navigation key is set.
//
// Up and Down stay native: done in code, the caret loses the column it keeps
// across short lines. So do Page Up/Down, and Home/End on Apple devices,
// where they scroll the page and do not move the caret (keyMove.ts).

export function useSelectionNow(editor: SlateEditor, on: boolean) {
  useEffect(() => {
    if (!on || IS_ANDROID) return;
    let pointerDown = false;
    const down = () => (pointerDown = true);
    const up = () => (pointerDown = false);
    const change = () => {
      if (pointerDown || editor.api.isComposing()) return;
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || !sel.rangeCount || !sel.anchorNode) return;
      if (!editor.api.hasEditableTarget(sel.anchorNode) || !editor.api.hasEditableTarget(sel.focusNode)) return;
      const range = editor.api.toSlateRange(sel, { exactMatch: false, suppressThrow: true });
      if (range && !(editor.selection && RangeApi.equals(range, editor.selection))) editor.tf.select(range);
    };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('pointerup', up, true);
    document.addEventListener('pointercancel', up, true);
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || editor.api.isComposing()) return;
      if (!editor.api.hasEditableTarget(e.target)) return;
      const move = keyMove(e, APPLE);
      const sel = window.getSelection();
      if (!move || !sel?.modify || !sel.rangeCount) return;
      e.preventDefault();
      sel.modify(...move);
      // A range that does not map is read by Slate later, as a native move.
      const range = editor.api.toSlateRange(sel, { exactMatch: false, suppressThrow: true });
      if (range) editor.tf.select(range);
    };
    document.addEventListener('selectionchange', change);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('keydown', key);
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('pointerup', up, true);
      document.removeEventListener('pointercancel', up, true);
      document.removeEventListener('selectionchange', change);
    };
  }, [editor, on]);
}
