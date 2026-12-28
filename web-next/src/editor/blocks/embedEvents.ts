import type { DragEvent, FocusEvent, SyntheticEvent } from 'react';
import { createPlatePlugin, type PlateEditor } from 'platejs/react';
import { KIND } from '../blockDragging';

// What happens inside a database in a document is the database's (spec 035,
// T052). It stands in the editor's React tree, so every key pressed in it, and
// in a menu or a panel opened from it, bubbles to the editor: Backspace on a
// cell would delete a block, an arrow would move the caret, a paste would land
// in the text.
//
// Stopping those events would hide them from the app as well (its shortcuts,
// the menus that close on a press outside). So the database marks them, and
// this plugin, the first in the list (kit.ts), answers for the editor: `true`
// means handled, and neither another plugin nor Slate looks at the event. The
// browser goes on with it as usual. The keys of the text are the text's
// already: a caret is never in the database.

const theirs = new WeakSet<Event>();
const mark = (e: SyntheticEvent) => void theirs.add(e.nativeEvent);

const EVENTS = [
  ...(['onKeyDown', 'onKeyUp', 'onBeforeInput', 'onInput', 'onCompositionStart', 'onCompositionUpdate', 'onCompositionEnd'] as const),
  ...(['onCopy', 'onCut', 'onPaste', 'onFocus', 'onBlur'] as const),
  ...(['onMouseDown', 'onMouseUp', 'onClick', 'onDoubleClick', 'onContextMenu', 'onPointerDown', 'onPointerUp'] as const),
  ...(['onDragStart', 'onDragEnter', 'onDragOver', 'onDragLeave', 'onDragEnd', 'onDrop'] as const),
] as const;

/** The focus moving to a cell leaves the selection in the text, and the
 *  browser cuts and pastes where that is: Mod+X on a cell cut the text that
 *  was selected. So it ends when the focus comes in. */
const leaveText = (e: FocusEvent) => {
  mark(e);
  const selection = getSelection();
  const at = selection?.anchorNode;
  if (at && !e.currentTarget.contains(at) && e.currentTarget.closest('[data-slate-editor]')?.contains(at)) selection.removeAllRanges();
};

/** A block on its way, or a file, is the document's wherever it is held: a
 *  block lands above or below the database. Anything else is not dropped into
 *  the text from here. */
const drag = (e: DragEvent) => {
  if (!e.dataTransfer.types.some((type) => type === KIND || type === 'Files')) mark(e);
};

/** Spread over the element around a database. */
export const ownEvents = {
  ...(Object.fromEntries(EVENTS.map((name) => [name, mark])) as Record<(typeof EVENTS)[number], (e: SyntheticEvent) => void>),
  onFocus: leaveText,
  onDragEnter: drag,
  onDragOver: drag,
  onDragLeave: drag,
  onDrop: drag,
};

export const EmbedEventsPlugin = createPlatePlugin({
  key: 'embed_events',
  handlers: Object.fromEntries(EVENTS.map((name) => [name, ({ event }: { event: SyntheticEvent }) => theirs.has(event.nativeEvent)])),
});

/** Plate's shortcuts (Mod+B and the like) listen on the text's own element, so
 *  they come before any mark: Mod+B on a cell made the text that was selected
 *  bold. They are the text's only: not those of a block's own controls. */
export function shortcutsInTextOnly(editor: PlateEditor) {
  for (const shortcut of Object.values(editor.meta.shortcuts)) {
    if (shortcut) shortcut.ignoreEventWhen = (e) => e.target instanceof Element && e.target.closest('[contenteditable]')?.getAttribute('contenteditable') === 'false';
  }
}
