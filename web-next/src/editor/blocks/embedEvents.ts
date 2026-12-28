import type { SyntheticEvent } from 'react';
import { createPlatePlugin } from 'platejs/react';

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

/** Spread over the element around a database. */
export const ownEvents = Object.fromEntries(EVENTS.map((name) => [name, mark])) as Record<(typeof EVENTS)[number], (e: SyntheticEvent) => void>;

export const EmbedEventsPlugin = createPlatePlugin({
  key: 'embed_events',
  handlers: Object.fromEntries(EVENTS.map((name) => [name, ({ event }: { event: SyntheticEvent }) => theirs.has(event.nativeEvent)])),
});
