import { createContext, useContext, useRef, useState, type ReactNode } from 'react';
import { createPlatePlugin, useEditorSelector, type RenderNodeWrapper } from 'platejs/react';
import type { TElement } from 'platejs';
import { t } from '../i18n';
import { Button } from '../ui/Button';
import { MenuIcon } from './menuIcons';
import { handlePath } from './blockOps';
import { selectedBlocks } from './selection';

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
// A block in a selection across several is tinted (T061, C3), and its grip
// opens the menu for all of them (Editor.tsx).

export type HandleActions = {
  /** Writers on a pointer; false for readers and on a phone. */
  shown: boolean;
  openMenu: (id: string, anchor: () => DOMRect | null) => void;
  addBelow: (id: string) => void;
};

export const HandleContext = createContext<HandleActions | null>(null);

/** The id of the block whose handle the caret's line shows, or null. */
function caretBlockId(editor: Parameters<Parameters<typeof useEditorSelector>[0]>[0]): string | null {
  const at = editor.selection?.anchor.path;
  if (!at) return null;
  const entry = editor.api.node<TElement>(handlePath(editor, at));
  return (entry?.[0].id as string | undefined) ?? null;
}

function WithHandle({ id, children }: { id: string; children: ReactNode }) {
  const actions = useContext(HandleContext);
  // A boolean per block: only the block the caret leaves and the one it
  // enters draw again.
  const caret = useEditorSelector((e) => caretBlockId(e) === id, [id]);
  // Part of a selection across several blocks (T061, mockup C3): a tint.
  const selected = useEditorSelector((e) => selectedBlocks(e).includes(id), [id]);
  const grip = useRef<HTMLButtonElement>(null);
  const [hover, setHover] = useState(false);
  if (!actions?.shown) return <>{children}</>;
  return (
    <div data-selected={selected || undefined} className="relative rounded-md data-selected:bg-accent-soft" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <div contentEditable={false} data-shown={hover || caret || undefined} className="invisible absolute top-0 right-full mr-50 flex select-none data-shown:visible">
        <Button emphasis="low" size="xs" keepFocus icon={<MenuIcon fn="addBlock" />} label={t('Add a block below')} onClick={() => actions.addBelow(id)} />
        <Button
          ref={grip}
          emphasis="low"
          size="xs"
          keepFocus
          icon={<MenuIcon fn="blockMenu" />}
          label={t('Block menu')}
          aria-haspopup="menu"
          onClick={() => actions.openMenu(id, () => grip.current?.getBoundingClientRect() ?? null)}
        />
      </div>
      {children}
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
    return <WithHandle id={id}>{children}</WithHandle>;
  };
};

export const BlockHandlePlugin = createPlatePlugin({ key: 'blockHandle', render: { aboveNodes: withHandle } });
