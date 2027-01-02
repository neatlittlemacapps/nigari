import { Fragment, useId, useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from 'react';
import { cva } from 'class-variance-authority';
import { DropLine } from './DropLine';

// The sidebar's tree of pages (spec 034, T003; mockup C1). It draws the rows
// it is given and fetches nothing: which pages, which are open, which is
// current, all come from the caller, so the same tree serves both of a
// workspace's sections and the phone's drawer.
//
// The ARIA tree pattern: one row in the tab order (the current page, else
// the first), the arrow keys move between the rows shown, Right opens a
// branch or steps into it, Left closes it or steps out to its parent, Home
// and End jump, Enter opens the page. Shift+F10 or the menu key opens the
// row's ⋯ menu, so the keyboard reaches what the pointer does, provided the
// caller's menu offers what + does ("Add a page inside"); the + and ⋯
// buttons themselves stay out of the tab order (a tree with two stops per
// row would be three times as long to Tab through).
//
// Indent is nesting, not a number: each branch's rows sit in a group padded
// by one step, so a row needs no depth of its own. The group follows its row
// rather than sitting inside it (each row says its aria-level): a treeitem
// that held its branch would be named, and read, with every page under it. On a phone (`indentUpTo`)
// the steps stop past a depth, so a deep page keeps room for its title.
//
// Dragging (R4) is the browser's own, only when `onDrop` is given and not on
// touch: the upper quarter of a row drops before it, the lower quarter after
// it (a DropLine), the middle inside it (a tint), unless the caller says the
// row takes nothing inside (a database). Only branches that are open are
// drawn.
//
// A right-click on a row opens the same menu as its ⋯. Renaming (`renaming`)
// puts a field in the row in place of its title: Enter or leaving it keeps
// the new title, Escape keeps the old one, and focus goes back to the row.
//
// Owns its look: no className or style from where it is used.

export type TreeNode = {
  id: string;
  /** Already translated where it is a placeholder ("Untitled"). */
  title: string;
  icon?: ReactNode;
  /** Muted, after the title: "Shared", "Collection". Already translated. */
  mark?: string;
  /** What opening it does, where that is not showing it ("New page from this
   *  template"): its tooltip, and read out after its name. */
  hint?: string;
  /** Rows under it; none or empty is a leaf (no chevron). */
  children?: TreeNode[];
};

export type TreePlace = 'before' | 'inside' | 'after';

export type TreeProps = {
  /** The tree's name, read out ("Pages"). Already translated. */
  label: string;
  nodes: TreeNode[];
  expanded: string[];
  onExpandedChange: (ids: string[]) => void;
  /** The page on screen, marked. */
  current?: string;
  onOpen: (id: string) => void;
  /** The + on a row: a page inside it. Without it, no +. The keyboard has
   *  no + of its own: the ⋯ menu must offer the same command. */
  onAdd?: (id: string) => void;
  /** The ⋯ on a row, with the element to hang the menu from. */
  onMenu?: (id: string, at: HTMLElement) => void;
  /** Names of the row's buttons, already translated, with the page's title. */
  addLabel?: (title: string) => string;
  menuLabel?: (title: string) => string;
  /** A row dropped on another. Without it, rows do not drag. */
  onDrop?: (id: string, target: string, place: TreePlace) => void;
  /** Whether a row takes a page inside it, dropped or made with its +.
   *  Without it, every row. */
  acceptsInside?: (id: string) => boolean;
  /** The row whose title is being edited. */
  renaming?: string | null;
  /** The title the field starts from: the stored one, '' for an untitled
   *  page, whose row shows a placeholder ("Untitled") that is not a title.
   *  Without it, the row's title. */
  renameFrom?: string;
  /** The edited title, or null when it was left as it was (Escape). */
  onRename?: (id: string, title: string | null) => void;
  /** The rename field's name, already translated. */
  renameLabel?: string;
  /** On a phone: finger-high rows, no dragging, the indent capped. */
  touch?: boolean;
  /** How many levels indent before the steps stop (phone). */
  indentUpTo?: number;
};

const row = cva(
  'relative flex w-full cursor-pointer items-center gap-100 rounded-md pr-100 text-text-default hover:bg-hover',
  {
    variants: {
      touch: { true: 'h-button-height-finger text-md', false: 'h-button-height-sm text-sm' },
      current: { true: 'bg-active font-button', false: '' },
      inside: { true: 'bg-active', false: '' },
    },
  },
);

// The row's buttons: seen while the pointer is over the row or the row has
// focus, and always on touch (no hover there). Kept as state rather than a
// group-hover class: a class a parent only names, with no style of its own,
// is one check-ui cannot tell from a typo.
const tool = cva(
  'flex shrink-0 cursor-pointer items-center justify-center rounded-sm text-text-muted hover:bg-hover hover:text-text-default',
  {
    variants: {
      touch: { true: 'size-button-height-finger', false: 'size-button-height-xs' },
      shown: { true: 'visible', false: 'invisible' },
    },
  },
);

// On touch the chevron is a finger's target (44 px), as the row is high.
const chevron = cva('flex shrink-0 cursor-pointer items-center justify-center rounded-sm text-text-muted hover:bg-hover hover:text-text-default', {
  variants: {
    leaf: { true: 'invisible', false: '' },
    touch: { true: 'size-button-height-finger', false: 'size-button-height-xs' },
  },
});

const group = cva('m-0 list-none p-0', {
  variants: { indent: { true: 'pl-300', false: '' } },
});

const Chevron = ({ open }: { open: boolean }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="size-button-icon-size-sm">
    <path d={open ? 'M6 9l6 6 6-6' : 'M9 6l6 6-6 6'} />
  </svg>
);
const Plus = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="size-button-icon-size-sm">
    <path d="M12 5v14M5 12h14" />
  </svg>
);
const Dots = (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="size-button-icon-size-sm">
    <circle cx="5" cy="12" r="1.8" />
    <circle cx="12" cy="12" r="1.8" />
    <circle cx="19" cy="12" r="1.8" />
  </svg>
);

// The row being dragged, shared by every tree on the screen: a page can be
// dragged from one of a workspace's sections into the other, and each is a
// Tree of its own. Not read from dataTransfer, which a drag over hides
// until the drop.
let dragging: string | null = null;

type Shown = { node: TreeNode; parent: string | null };

/** The rows on screen, top to bottom, with each one's parent. */
function shown(nodes: TreeNode[], open: Set<string>, parent: string | null = null, out: Shown[] = []): Shown[] {
  for (const node of nodes) {
    out.push({ node, parent });
    if (node.children?.length && open.has(node.id)) shown(node.children, open, node.id, out);
  }
  return out;
}

export function Tree(props: TreeProps) {
  const { label, nodes, expanded, onExpandedChange, current, onOpen, onMenu, onDrop, touch = false } = props;
  const open = new Set(expanded);
  const rows = shown(nodes, open);
  const byId = new Map(rows.map((r) => [r.node.id, r]));
  // A row may not go inside itself or anything under it.
  const within = (id: string, of: string) => {
    for (let at: string | null = id; at; at = byId.get(at)?.parent ?? null) if (at === of) return true;
    return false;
  };
  const [focusId, setFocusId] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ id: string; target: string; place: TreePlace } | null>(null);
  const els = useRef(new Map<string, HTMLElement>());
  // A row is named by its own title and mark, not by its text: a treeitem
  // holds its branch, and its text would be every page under it too.
  const ids = useId();
  const nameId = (id: string, part: string) => `${ids}-${id}-${part}`;

  // The one row in the tab order: the focused one while it is still shown,
  // else the current page, else the first row.
  const stop = rows.find((r) => r.node.id === focusId)?.node.id ?? rows.find((r) => r.node.id === current)?.node.id ?? rows[0]?.node.id;

  const toggle = (id: string, to: boolean) => {
    if (to === open.has(id)) return;
    // Closing a branch that holds the focused row (its chevron, pressed):
    // the row leaves the page, so focus goes to the branch, not the body.
    if (!to && focused && focused !== id && within(focused, id)) focus(id);
    onExpandedChange(to ? [...expanded, id] : expanded.filter((x) => x !== id));
  };
  const focus = (id: string) => {
    setFocusId(id);
    els.current.get(id)?.focus();
  };

  const onKey = (e: KeyboardEvent<HTMLElement>, at: Shown) => {
    if (e.target !== e.currentTarget) return; // a key inside a row's button
    const i = rows.indexOf(at);
    const { node } = at;
    const branch = !!node.children?.length;
    let done = true;
    if (e.key === 'ArrowDown') rows[i + 1] && focus(rows[i + 1].node.id);
    else if (e.key === 'ArrowUp') rows[i - 1] && focus(rows[i - 1].node.id);
    else if (e.key === 'Home') rows[0] && focus(rows[0].node.id);
    else if (e.key === 'End') rows.length && focus(rows[rows.length - 1].node.id);
    else if (e.key === 'ArrowRight') {
      if (branch && !open.has(node.id)) toggle(node.id, true);
      else if (branch) focus(node.children![0].id);
    } else if (e.key === 'ArrowLeft') {
      if (branch && open.has(node.id)) toggle(node.id, false);
      else if (at.parent) focus(at.parent);
    } else if (e.key === 'Enter') onOpen(node.id);
    else if (onMenu && (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey))) onMenu(node.id, e.currentTarget);
    else done = false;
    if (done) e.preventDefault();
  };

  const place = (e: DragEvent<HTMLElement>, id: string): TreePlace => {
    const box = e.currentTarget.getBoundingClientRect();
    const y = (e.clientY - box.top) / box.height;
    if (props.acceptsInside && !props.acceptsInside(id)) return y < 0.5 ? 'before' : 'after';
    return y < 0.25 ? 'before' : y > 0.75 ? 'after' : 'inside';
  };
  const canDrag = !!onDrop && !touch;

  const draw = (list: TreeNode[], depth: number, parent: string | null): ReactNode =>
    list.map((node) => {
      const at = byId.get(node.id) ?? { node, parent };
      const branch = !!node.children?.length;
      const isOpen = branch && open.has(node.id);
      const target = drag && drag.target === node.id ? drag.place : null;
      const shownTools = touch || hovered === node.id || focused === node.id;
      return (
        <Fragment key={node.id}>
        <li
          role="treeitem"
          aria-level={depth + 1}
          aria-expanded={branch ? isOpen : undefined}
          aria-selected={node.id === current}
          aria-current={node.id === current ? 'page' : undefined}
          aria-labelledby={node.mark ? `${nameId(node.id, 'title')} ${nameId(node.id, 'mark')}` : nameId(node.id, 'title')}
          title={node.hint}
          aria-description={node.hint}
          tabIndex={node.id === stop ? 0 : -1}
          ref={(el) => {
            if (el) els.current.set(node.id, el);
            else els.current.delete(node.id);
          }}
          onFocus={(e) => {
            if (e.target !== e.currentTarget) return;
            setFocusId(node.id);
            setFocused(node.id);
          }}
          onBlur={(e) => e.target === e.currentTarget && setFocused((f) => (f === node.id ? null : f))}
          onKeyDown={(e) => onKey(e, at)}
          // The ring is on the treeitem, which takes the focus; the row inside
          // it only draws.
          className="rounded-md outline-none focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus"
        >
          <div
            className={row({ touch, current: node.id === current, inside: target === 'inside' })}
            onClick={() => props.renaming !== node.id && onOpen(node.id)}
            onContextMenu={
              onMenu
                ? (e) => {
                    e.preventDefault();
                    onMenu(node.id, e.currentTarget);
                  }
                : undefined
            }
            onMouseEnter={() => setHovered(node.id)}
            onMouseLeave={() => setHovered((h) => (h === node.id ? null : h))}
            draggable={canDrag}
            onDragStart={
              canDrag
                ? (e) => {
                    dragging = node.id;
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', node.title);
                  }
                : undefined
            }
            onDragOver={
              canDrag
                ? (e) => {
                    if (!dragging || within(node.id, dragging)) return;
                    e.preventDefault();
                    const p = place(e, node.id);
                    if (drag?.target !== node.id || drag.place !== p) setDrag({ id: dragging, target: node.id, place: p });
                  }
                : undefined
            }
            onDragLeave={canDrag ? (e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDrag((d) => (d?.target === node.id ? null : d)) : undefined}
            onDrop={
              canDrag
                ? (e) => {
                    e.preventDefault();
                    const from = dragging;
                    setDrag(null);
                    dragging = null;
                    if (from && !within(node.id, from)) onDrop!(from, node.id, place(e, node.id));
                  }
                : undefined
            }
            onDragEnd={
              canDrag
                ? () => {
                    setDrag(null);
                    dragging = null;
                  }
                : undefined
            }
          >
            <span
              aria-hidden="true"
              className={chevron({ leaf: !branch, touch })}
              onClick={(e) => {
                e.stopPropagation();
                toggle(node.id, !isOpen);
              }}
            >
              <Chevron open={isOpen} />
            </span>
            {node.icon && <span className="flex size-button-icon-size-md shrink-0 items-center justify-center">{node.icon}</span>}
            {props.renaming === node.id ? (
              <RenameField
                title={props.renameFrom ?? node.title}
                placeholder={node.title}
                touch={touch}
                label={props.renameLabel ?? ''}
                onDone={(title) => {
                  props.onRename?.(node.id, title);
                  focus(node.id);
                }}
              />
            ) : (
              <span id={nameId(node.id, 'title')} className="min-w-0 truncate">
                {node.title}
              </span>
            )}
            <span className="ml-auto" />
            {/* A space between title and mark: none shows in a flex row, but
                the name read from the text needs it. */}
            {node.mark && ' '}
            {node.mark && (
              <span id={nameId(node.id, 'mark')} className="shrink-0 text-xs text-text-muted">
                {node.mark}
              </span>
            )}
            {props.onAdd && (!props.acceptsInside || props.acceptsInside(node.id)) && (
              <span
                role="button"
                tabIndex={-1}
                aria-label={props.addLabel?.(node.title)}
                className={tool({ touch, shown: shownTools })}
                onClick={(e) => {
                  e.stopPropagation();
                  props.onAdd!(node.id);
                }}
              >
                {Plus}
              </span>
            )}
            {onMenu && (
              <span
                role="button"
                tabIndex={-1}
                aria-label={props.menuLabel?.(node.title)}
                className={tool({ touch, shown: shownTools })}
                onClick={(e) => {
                  e.stopPropagation();
                  onMenu(node.id, e.currentTarget);
                }}
              >
                {Dots}
              </span>
            )}
            {(target === 'before' || target === 'after') && <DropLine edge={target === 'before' ? 'top' : 'bottom'} />}
          </div>
        </li>
          {isOpen && (
            <li role="none">
              <ul role="group" className={group({ indent: props.indentUpTo === undefined || depth < props.indentUpTo })}>
                {draw(node.children!, depth + 1, node.id)}
              </ul>
            </li>
          )}
        </Fragment>
      );
    });

  return (
    <ul role="tree" aria-label={label} className="m-0 flex list-none flex-col p-0">
      {draw(nodes, 0, null)}
    </ul>
  );
}

/** The title as a field, in the row (Rename). Its text is chosen when it
 *  opens, so typing replaces it. Done once: Enter, then the blur it causes,
 *  must not rename twice. */
// A finger high on touch, as the row is: typing a title on a phone starts
// with hitting the field.
const renameLook = cva(
  'w-full min-w-0 rounded-sm border-(length:--border-width-hairline) border-border-strong bg-surface-raised px-100 text-text-default outline-none focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus',
  { variants: { touch: { true: 'h-button-height-finger text-md', false: 'h-button-height-xs text-sm' } } },
);

function RenameField({ title, placeholder, touch, label, onDone }: { title: string; placeholder: string; touch: boolean; label: string; onDone: (title: string | null) => void }) {
  const [value, setValue] = useState(title);
  const done = useRef(false);
  const finish = (to: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(to);
  };
  return (
    <input
      aria-label={label}
      value={value}
      placeholder={placeholder}
      ref={(el) => {
        if (el && !done.current && document.activeElement !== el) {
          el.focus();
          el.select();
        }
      }}
      onChange={(e) => setValue(e.target.value)}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') finish(value);
        else if (e.key === 'Escape') finish(null);
      }}
      onBlur={() => finish(value)}
      className={renameLook({ touch })}
    />
  );
}
