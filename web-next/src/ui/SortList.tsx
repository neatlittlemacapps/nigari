import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { cva } from 'class-variance-authority';
import { Button } from './Button';
import { DropLine } from './DropLine';
import { Menu, MenuItem } from './Menu';

// A list whose entries open and change places (spec 035, T040, T041; the
// properties mockup, frames 1 and 2): a database's properties, the options of
// a select, a status's options under its three groups. Each entry is its grip
// and one button: what it is, muted what kind it is, and an arrow.
//
// The grip is dragged with a mouse or a finger, within a group or into
// another. Pressed, it has a menu with Move up and Move down; the arrow keys
// do the same, for the keyboard. Focus stays on the grip of what moved.
//
// A list whose entries do not open but are shown or hidden has an eye in the
// place of the arrow (spec 036, T019 and T020; its mockup, frame 1b): a view's
// groups. An entry that is `fixed` has no grip, and stands after the others.
//
// Owns its look: no className or style from where it is used. Every string is
// the caller's, already translated.

export type SortEntry = { key: string; /** Its name, for its grip. */ name: string; content: ReactNode; detail?: string; /** Keeps its place, after those that move. */ fixed?: boolean; /** Is it shown? `label` says what a press does: "Hide Doing". */ eye?: { on: boolean; label: string } };
export type SortGroup = { key: string; label?: string; entries: readonly SortEntry[]; /** After its entries: a way to add one. */ end?: ReactNode };

export type SortListProps = {
  label: string;
  groups: readonly SortGroup[];
  finger?: boolean;
  /** Absent for a list whose entries do not open. */
  onOpen?: (key: string) => void;
  /** An entry's eye was pressed. */
  onEye?: (key: string) => void;
  /** To this place among the group's other entries. */
  onMove: (key: string, group: string, index: number) => void;
  /** The entry whose step was just left: it takes the focus. */
  returnTo?: string;
  labels: { move: (name: string) => string; up: string; down: string; back: string };
};

const grip = cva('flex shrink-0 cursor-grab touch-none items-center justify-center rounded-sm text-text-muted select-none hover:bg-hover focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus', {
  variants: { finger: { true: 'size-button-height-finger', false: 'size-button-height-xs' } },
});
const entry = cva('flex w-full min-w-0 cursor-pointer items-center gap-200 rounded-sm px-100 text-left text-text-default hover:bg-hover focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus', {
  variants: { finger: { true: 'min-h-button-height-finger text-md', false: 'min-h-button-height-md text-sm' } },
});
/** What an entry is, where pressing it does nothing. */
const still = cva('flex w-full min-w-0 items-center gap-200 px-100 text-text-default', {
  variants: { finger: { true: 'min-h-button-height-finger text-md', false: 'min-h-button-height-md text-sm' } },
});
/** In line with the entries that have a grip. */
const noGrip = cva('shrink-0', { variants: { finger: { true: 'size-button-height-finger', false: 'size-button-height-xs' } } });
const line = cva('relative flex items-center', { variants: { dragged: { true: 'opacity-(--button-disabled-opacity)', false: '' } } });

/** Further than this and a press on the grip is a drag. */
const SLACK = 4;
/** This near its edge, a list that scrolls does so under the drag. */
const EDGE = 24;

type Place = { group: string; index: number };

export function SortList({ label, groups, finger = false, onOpen, onEye, onMove, returnTo, labels }: SortListProps) {
  const box = useRef<HTMLDivElement>(null);
  const press = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const swallow = useRef(false);
  const [drag, setDrag] = useState<{ key: string; to: Place | null } | null>(null);
  const [menu, setMenu] = useState<{ key: string; at: HTMLElement } | null>(null);
  const [open, setOpen] = useState(false);
  const find = (key: string) => {
    for (const g of groups) {
      const index = g.entries.findIndex((e) => e.key === key);
      if (index >= 0) return { group: g, index, entry: g.entries[index] };
    }
    return undefined;
  };

  /** Where a drop would put it, counted among the others. */
  const placeAt = (key: string, y: number): Place | null => {
    const parts = [...(box.current?.querySelectorAll<HTMLElement>('[data-sort-group]') ?? [])];
    if (!parts.length) return null;
    const part = parts.find((p) => y < p.getBoundingClientRect().bottom) ?? parts[parts.length - 1];
    const others = [...part.querySelectorAll<HTMLElement>('[data-sort-entry]')].filter((el) => el.dataset.sortEntry !== key);
    const at = others.findIndex((el) => {
      const r = el.getBoundingClientRect();
      return y < r.top + r.height / 2;
    });
    return { group: part.dataset.sortGroup!, index: at < 0 ? others.length : at };
  };
  /** What it would change places with. */
  const next = (at: ReturnType<typeof find>, by: -1 | 1) => {
    const other = at?.group.entries[at.index + by];
    return other?.fixed ? undefined : other;
  };
  const step = (key: string, by: -1 | 1) => {
    const at = find(key);
    if (at && next(at, by)) onMove(key, at.group.key, at.index + by);
  };

  const handlers = (key: string) => ({
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      press.current = { x: e.clientX, y: e.clientY, moved: false };
    },
    onPointerMove: (e: PointerEvent<HTMLButtonElement>) => {
      const p = press.current;
      if (!p) return;
      if (!p.moved && Math.hypot(e.clientX - p.x, e.clientY - p.y) < SLACK) return;
      p.moved = true;
      const scroller = scrollerOf(box.current);
      if (scroller) {
        const r = scroller.getBoundingClientRect();
        if (e.clientY < r.top + EDGE) scroller.scrollTop -= EDGE / 2;
        else if (e.clientY > r.bottom - EDGE) scroller.scrollTop += EDGE / 2;
      }
      setDrag({ key, to: placeAt(key, e.clientY) });
    },
    onPointerUp: (e: PointerEvent<HTMLButtonElement>) => {
      const dragged = press.current?.moved;
      press.current = null;
      if (!dragged) return;
      // The click of this release, where one follows: never after a finger's
      // drag, and not always once the entry has moved.
      swallow.current = true;
      window.setTimeout(() => (swallow.current = false));
      const to = placeAt(key, e.clientY);
      const from = find(key);
      setDrag(null);
      if (to && from && (to.group !== from.group.key || to.index !== from.index)) onMove(key, to.group, to.index);
    },
    onPointerCancel: () => {
      press.current = null;
      setDrag(null);
    },
    onClick: (e: { currentTarget: HTMLButtonElement }) => {
      if (swallow.current) return;
      setMenu({ key, at: e.currentTarget });
      setOpen(true);
    },
    onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      step(key, e.key === 'ArrowUp' ? -1 : 1);
    },
  });

  const grips = groups.some((g) => g.entries.some((e) => !e.fixed));
  const picked = menu && find(menu.key);
  const move = (by: -1 | 1) => {
    setOpen(false);
    if (menu) step(menu.key, by);
  };
  return (
    <div ref={box} role="group" aria-label={label} className="flex flex-col gap-100">
      {groups.map((g) => {
        const others = g.entries.filter((e) => e.key !== drag?.key && !e.fixed);
        const to = drag?.to?.group === g.key ? drag.to.index : -1;
        return (
          <div key={g.key} data-sort-group={g.key} className="flex flex-col">
            {g.label && <span className="px-150 pt-100 pb-50 text-xs text-text-muted">{g.label}</span>}
            {g.entries.length > 0 && (
              <ul aria-label={g.label ?? label} className="m-0 flex list-none flex-col p-0">
                {g.entries.map((e) => {
                  const at = others.indexOf(e);
                  return (
                    <li key={e.key} data-sort-entry={e.fixed ? undefined : e.key} className={line({ dragged: e.key === drag?.key })}>
                      {at >= 0 && at === to && <DropLine edge="top" />}
                      {at >= 0 && to === others.length && at === others.length - 1 && <DropLine edge="bottom" />}
                      {e.fixed ? (
                        grips && <span className={noGrip({ finger })} />
                      ) : (
                        <button type="button" aria-label={labels.move(e.name)} aria-haspopup="menu" className={grip({ finger })} {...handlers(e.key)}>
                          {GRIP}
                        </button>
                      )}
                      {onOpen ? (
                        <button type="button" data-return={returnTo === e.key ? '' : undefined} className={entry({ finger })} onClick={() => onOpen(e.key)}>
                          <span className="flex min-w-0 items-center gap-200">{e.content}</span>
                          {/* A space, so a screen reader does not run the two together. */}{' '}
                          {e.detail && <span className="ml-auto shrink-0 text-xs text-text-muted">{e.detail}</span>}
                          <span className={e.detail ? 'flex shrink-0 text-text-muted' : 'ml-auto flex shrink-0 text-text-muted'}>{ARROW}</span>
                        </button>
                      ) : (
                        <span className={still({ finger })}>{e.content}</span>
                      )}
                      {e.eye && (
                        <span className="flex shrink-0">
                          <Button emphasis="low" size={finger ? 'finger' : 'xs'} icon={e.eye.on ? EYE : NO_EYE} label={e.eye.label} onClick={() => onEye?.(e.key)} />
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {g.end}
          </div>
        );
      })}
      <Menu
        open={open}
        sheet={finger}
        label={picked ? labels.move(picked.entry.name) : label}
        title={picked?.entry.name}
        backLabel={labels.back}
        anchor={() => menu?.at.getBoundingClientRect() ?? null}
        onClose={() => setOpen(false)}
        onClosed={() => menu?.at.focus()}
      >
        {picked && next(picked, -1) && <MenuItem icon={UP} label={labels.up} onClick={() => move(-1)} />}
        {picked && next(picked, 1) && <MenuItem icon={DOWN} label={labels.down} onClick={() => move(1)} />}
      </Menu>
    </div>
  );
}

function scrollerOf(el: HTMLElement | null): HTMLElement | null {
  for (let p = el?.parentElement ?? null; p; p = p.parentElement) {
    if (p.scrollHeight > p.clientHeight && /auto|scroll/.test(getComputedStyle(p).overflowY)) return p;
  }
  return null;
}

const Glyph = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-menu-icon-size">
    <path d={d} />
  </svg>
);
const ARROW = <Glyph d="M9 6l6 6-6 6" />;
const EYE = <Glyph d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7M12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6" />;
const NO_EYE = <Glyph d="M10 5.2A9.6 9.6 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3 3.6M6.5 6.6A17 17 0 0 0 2 12s4 7 10 7a9.7 9.7 0 0 0 5-1.4M10 10a3 3 0 0 0 4.2 4.2M3 3l18 18" />;
const UP = <Glyph d="M12 19V5M6 11l6-6 6 6" />;
const DOWN = <Glyph d="M12 5v14M6 13l6 6 6-6" />;
const GRIP = <Glyph d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" />;
