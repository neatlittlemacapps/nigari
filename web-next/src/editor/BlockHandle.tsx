import { createContext, useContext, useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { createPlatePlugin, useEditorSelector, type RenderNodeWrapper } from 'platejs/react';
import type { TElement } from 'platejs';
import { plural, t } from '../i18n';
import { Button } from '../ui/Button';
import { MenuIcon } from './menuIcons';
import { handlePath } from './blockOps';
import { selectedBlocks } from './selection';
import { DropLine } from '../ui/DropLine';
import { blockDragOver, blockDrop, endBlockDrag } from './blockDragging';
import { useDragged, useDropEdge } from './dragStore';
import { CommentsContext } from './commentsContext';

// The handle beside a block (spec 033, T060; mockup C1): + and a grip in the
// margin, on the block under the pointer and on the block with the caret.
// The grip opens the block menu; ⌘/ opens the same menu from the keyboard
// (Editor.tsx), as web/ does (#818). Dragging by the grip is T062.
//
// It wraps each block the handle stands for (a top-level block, or a block
// inside a column) rather than following the pointer: the wrapper's own
// hover shows it (a state, not Tailwind's `group`, which check-ui refuses as
// a class that makes no CSS), with no measuring and no position to keep up to date while
// the page scrolls or a remote edit moves the text. Nothing shows on a phone
// (C5: nothing hovers there; the bar above the keyboard opens the menu).
// In a later column the handle stands one divider further left: the gap
// between columns belongs to the width divider (web/'s decision of
// 2026-11-24), and the block keeps its handle a moment after the pointer
// leaves, so the pointer can cross the divider to it.
// A block in a selection across several is tinted (T061, C3), and its grip
// opens the menu for all of them (Editor.tsx).

export type HandleActions = {
  /** Writers on a pointer; false for readers and on a phone. */
  shown: boolean;
  openMenu: (id: string, anchor: () => DOMRect | null) => void;
  addBelow: (id: string) => void;
  /** The blocks an open block menu acts on: tinted while it is open, so the
   *  person sees what it will change (web/'s decision of 2026-11-24). */
  menuFor: readonly string[];
  /** The grip's dragstart (T062): `el` is the block, drawn under the pointer. */
  drag: (id: string, e: DragEvent, el: Element | null) => void;
};

export const HandleContext = createContext<HandleActions | null>(null);

/** The id of the block whose handle the caret's line shows, or null. */
function caretBlockId(editor: Parameters<Parameters<typeof useEditorSelector>[0]>[0]): string | null {
  const at = editor.selection?.anchor.path;
  if (!at) return null;
  const entry = editor.api.node<TElement>(handlePath(editor, at));
  return (entry?.[0].id as string | undefined) ?? null;
}

/** How long a block in a later column keeps its handle after the pointer
 *  leaves it: long enough to cross the divider to the handle. */
const GRACE_MS = 300;

function WithHandle({ id, later, layout, inColumn, children }: { id: string; later: boolean; layout: boolean; inColumn: boolean; children: ReactNode }) {
  const actions = useContext(HandleContext);
  // A boolean per block: only the block the caret leaves and the one it
  // enters draw again.
  const caret = useEditorSelector((e) => caretBlockId(e) === id, [id]);
  // Part of a selection across several blocks (T061, mockup C3): a tint.
  const selected = useEditorSelector((e) => selectedBlocks(e).includes(id), [id]);
  const grip = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  // A drag by the grip (T062, mockup C4): the block dimmed in place while
  // dragged, and the line at the edge where it would land.
  const dragged = useDragged(id);
  const drop = useDropEdge(id);
  const [hover, setHover] = useState(false);
  const grace = useRef(0);
  useEffect(() => () => clearTimeout(grace.current), []);
  const enter = () => {
    clearTimeout(grace.current);
    setHover(true);
  };
  const leave = () => {
    clearTimeout(grace.current);
    if (later) grace.current = window.setTimeout(() => setHover(false), GRACE_MS);
    else setHover(false);
  };
  // Comments on the block (slice 6, mockup C3): a mark with the open count
  // to the right of it, for readers too, and the block tinted while the
  // panel's box is on it (C4). Readers and phones get a wrapper for it only
  // while there is a mark or a tint: a block in a wrapper takes the page's
  // selection into Slate a little later, and next-editor-phone-bar.mjs,
  // which presses Bold the moment after Shift+Home, then failed on every
  // block.
  const comments = useContext(CommentsContext);
  const count = comments?.counts.get(id) ?? 0;
  const focused = comments?.focus === id;
  const mark = count > 0 && comments && (
    // In a column the mark stands inside the column, in room the block
    // makes for it: beside the block it covered the next column's text
    // (code review).
    <div contentEditable={false} className={inColumn ? 'absolute top-0 right-0 select-none' : 'absolute top-0 left-full ml-100 select-none'}>
      <Button
        emphasis="low"
        size="xs"
        pressed={focused}
        icon={<MenuIcon fn="comment" />}
        aria-label={plural(count, '{n} comment', '{n} comments')}
        onClick={() => comments.open(id)}
      >
        {count}
      </Button>
    </div>
  );
  if (!actions?.shown) {
    if (!mark && !focused) return <>{children}</>;
    return (
      <div
        data-comment-block={id}
        data-selected={focused || undefined}
        data-column-mark={(inColumn && !!mark) || undefined}
        className="relative rounded-md data-selected:bg-accent-soft data-column-mark:pr-comments-panel-page-gutter"
      >
        {children}
        {mark}
      </div>
    );
  }
  return (
    <div
      ref={box}
      data-comment-block={id}
      data-column-mark={(inColumn && !!mark) || undefined}
      data-selected={selected || focused || actions.menuFor.includes(id) || undefined}
      data-dragged={dragged || undefined}
      className="relative rounded-md data-dragged:opacity-(--editor-dragged-opacity) data-selected:bg-accent-soft data-column-mark:pr-comments-panel-page-gutter"
      onMouseEnter={enter}
      onMouseLeave={leave}
    >
      {/* A layout draws no grip of its own (T065's audit): its grip sat 2 px
          from its first column's, under it, so it could not be reached, and
          showed as a stray grip beside the first column while the pointer was
          in a later one. Its wrapper stays for the tint, the dimming and the
          drop line before and after it. */}
      {!layout && (
        <div
          contentEditable={false}
          data-shown={hover || caret || undefined}
          data-later={later || undefined}
          className="invisible absolute top-0 right-full mr-50 flex select-none data-later:mr-600 data-shown:visible"
        >
          <Button emphasis="low" size="xs" keepFocus icon={<MenuIcon fn="addBlock" />} label={t('Add a block below')} onClick={() => actions.addBelow(id)} />
          <Button
            ref={grip}
            emphasis="low"
            size="xs"
            // Not keepFocus: a mousedown kept from its default never starts
            // the drag. Slate keeps the selection while the grip has focus,
            // and the menu gives the text its focus back when it closes.
            icon={<MenuIcon fn="blockMenu" />}
            label={t('Block menu')}
            aria-haspopup="menu"
            draggable
            onDragStart={(e) => actions.drag(id, e, box.current)}
            onDragEnd={endBlockDrag}
            onClick={() => actions.openMenu(id, () => grip.current?.getBoundingClientRect() ?? null)}
          />
        </div>
      )}
      {children}
      {mark}
      {drop && <DropLine edge={drop} />}
    </div>
  );
}

const withHandle: RenderNodeWrapper = ({ editor, element, path }) => {
  const id = element.id;
  if (typeof id !== 'string' || !path) return;
  // Only the blocks a handle stands for: not a list's inner line, a table
  // cell's paragraph, or a column itself.
  const own = handlePath(editor, path);
  if (own.length !== path.length) return;
  return function Handled({ children }) {
    return (
      <WithHandle id={id} later={own.length === 3 && own[1] > 0} layout={element.type === 'column_group'} inColumn={own.length === 3}>
        {children}
      </WithHandle>
    );
  };
};

export const BlockHandlePlugin = createPlatePlugin({
  key: 'blockHandle',
  render: { aboveNodes: withHandle },
  // A block drag's dragover and drop are the handle's, not Slate's (which
  // would move the selected text): handled here, Slate never sees them.
  handlers: {
    onDragOver: ({ editor, event }) => blockDragOver(editor, event),
    onDrop: ({ editor, event }) => blockDrop(editor, event),
  },
});
