import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type MutableRefObject, type ReactNode, type RefObject, type SyntheticEvent } from 'react';
import { cva } from 'class-variance-authority';
import { Button } from './Button';
import type { Hue } from './hues';
import { EditorPanel, LineEditor } from './ValueEditor';

// Rows under one another, each with its name, what it says and its ⋯: a day of
// the calendar, and the rows a calendar or a timeline has no place for (spec
// 036, T031 and T036). RowList is the list, RowListPanel the same in a panel.
//
// Owns its look: no className or style from where it is used. Every string is
// the caller's, already translated.

/** What a row says where it stands by its date. */
export type DatedRow = {
  name: string;
  href: string;
  icon?: ReactNode;
  /** Its colour, by what it stands for: said in `about` too. */
  hue?: Hue;
  /** What its place has no room for, in words: "Status: Doing, #desk". */
  about?: string;
  /** The same, drawn under its name where the rows are listed. */
  line?: ReactNode;
};
/** A name that is a field: of a new row, or Rename. */
export type NameField = { label: string; value: string; onSave: (name: string) => void; onClose: () => void };
type RowMenu = { label: string; open: (at: HTMLElement) => void };

export const isMenuKey = (e: KeyboardEvent) => e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey);

export const Dots = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="size-button-icon-size-md text-text-muted">
    <circle cx="5" cy="12" r="2" />
    <circle cx="12" cy="12" r="2" />
    <circle cx="19" cy="12" r="2" />
  </svg>
);

/** The focus goes back to the name once its field is closed by a key. */
export function useNaming(naming: NameField | undefined, link: RefObject<HTMLElement>) {
  const back = useRef(false);
  useEffect(() => {
    if (naming || !back.current) return;
    back.current = false;
    link.current?.focus();
  }, [naming, link]);
  return (key: boolean) => {
    back.current = key;
    naming?.onClose();
  };
}

/** Opens a row's menu at `link`, by a right click or its key anywhere on it. */
export const menuAt = (menu: RowMenu | undefined, link: RefObject<HTMLElement>, naming?: NameField) => (e: SyntheticEvent<HTMLElement>) => {
  if (!menu || naming || !link.current || !e.currentTarget.contains(e.target as Node)) return;
  e.preventDefault();
  menu.open(link.current);
};

/** How many rows a list draws before "Show more". */
const LISTED = 50;

export type RowListProps<R> = {
  rows: readonly R[];
  rowKey: (row: R) => string;
  row: (row: R) => DatedRow;
  finger?: boolean;
  /** The end of a long list. */
  showMore: string;
  onOpen?: (row: R, e: MouseEvent<HTMLAnchorElement>) => void;
  menu?: { label: (row: R) => string; open: (row: R, anchor: HTMLElement) => void };
  naming?: NameField & { row: string };
  current?: string;
  /** Their day, where they can be dragged from here. */
  day?: string;
  held?: string;
};

export function RowList<R>({ rows, rowKey, row, onOpen, menu, naming, current, finger = false, showMore, day, held }: RowListProps<R>) {
  const [most, setMost] = useState(LISTED);
  // A new row stands last: it is drawn, or its name has no field.
  const namedAt = naming ? rows.findIndex((r) => rowKey(r) === naming.row) : -1;
  if (namedAt >= most) setMost(namedAt + 1);
  return (
    <>
      <ul className="m-0 flex list-none flex-col p-0">
        {rows.slice(0, most).map((r) => {
          const key = rowKey(r);
          return (
            <Line
              key={key}
              row={key}
              day={day}
              content={row(r)}
              finger={finger}
              look={held === key ? 'held' : current === key ? 'current' : 'plain'}
              onOpen={onOpen && ((e) => onOpen(r, e))}
              menu={menu && { label: menu.label(r), open: (at) => menu.open(r, at) }}
              naming={naming?.row === key ? naming : undefined}
            />
          );
        })}
      </ul>
      {rows.length > most && (
        <span className="flex p-100">
          <Button emphasis="low" size={finger ? 'finger' : 'sm'} onClick={() => setMost(most + LISTED)}>
            {showMore}
          </Button>
        </span>
      )}
    </>
  );
}

const line = cva('relative flex min-w-0 items-start gap-100 border-b-(length:--border-width-hairline) border-border-default last:border-transparent', {
  variants: { look: { plain: '', current: 'bg-primary-subtle', held: 'bg-surface-raised shadow-overlay' }, finger: { true: 'py-100', false: 'px-100 py-50' } },
});
// The whole line opens it, as a card does.
const lineName = cva('flex min-w-0 items-center gap-150 text-text-default outline-none after:absolute after:inset-0 after:rounded-sm focus-visible:after:border-(length:--focus-width) focus-visible:after:border-focus', {
  variants: { finger: { true: 'min-h-button-height-finger text-lg', false: 'min-h-button-height-sm text-sm font-button' } },
});

type LineProps = { row: string; day?: string; content: DatedRow; finger: boolean; look: 'plain' | 'current' | 'held'; onOpen?: (e: MouseEvent<HTMLAnchorElement>) => void; menu?: RowMenu; naming?: NameField };

function Line({ row, day, content, finger, look, onOpen, menu, naming }: LineProps) {
  const link = useRef<HTMLAnchorElement>(null);
  const close = useNaming(naming, link);
  const showMenu = menuAt(menu, link, naming);
  return (
    <li data-row={row} data-on={day} aria-current={look === 'current' || undefined} className={line({ look, finger })} onContextMenu={showMenu} onKeyDown={(e) => isMenuKey(e) && showMenu(e)}>
      <div className="flex w-full min-w-0 flex-col gap-50 pb-100">
        {naming ? (
          <LineEditor kind="name" label={naming.label} value={naming.value} finger={finger} onSave={naming.onSave} onClose={close} />
        ) : (
          <a ref={link} href={content.href} draggable={false} data-holds="" onClick={onOpen} className={lineName({ finger })}>
            {content.icon && (
              <span aria-hidden="true" className="flex shrink-0">
                {content.icon}
              </span>
            )}
            <span className="min-w-0 break-words">{content.name}</span>
          </a>
        )}
        {content.line}
      </div>
      {menu && !naming && (
        <span className="relative flex shrink-0">
          <Button emphasis="low" size={finger ? 'finger' : 'sm'} icon={<Dots />} label={menu.label} onClick={(e) => menu.open(e.currentTarget)} />
        </span>
      )}
    </li>
  );
}

// ---- In a panel ----

export type RowListPanelProps<R> = {
  /** Null, or none: it is closed. */
  rows: readonly R[] | null | undefined;
  /** The button it was opened from. */
  from: MutableRefObject<HTMLElement | null>;
  title: string;
  doneLabel: string;
  onClose: () => void;
} & Omit<RowListProps<R>, 'rows' | 'naming' | 'day' | 'held' | 'current'>;

export function RowListPanel<R>({ rows, from, title, doneLabel, onClose, onOpen, menu, finger = false, ...list }: RowListPanelProps<R>) {
  const after = useRef<(() => void) | null>(null);
  return (
    <EditorPanel
      open={!!rows?.length}
      onClose={onClose}
      onClosed={() => {
        after.current?.();
        after.current = null;
      }}
      from={from}
      sheet={finger}
      label={title}
      doneLabel={doneLabel}
      head={{}}
    >
      {rows && (
        <RowList
          {...list}
          rows={rows}
          finger={finger}
          onOpen={(r, e) => {
            onOpen?.(r, e);
            // Opened beside it: the list has done its work.
            if (e.defaultPrevented) onClose();
          }}
          menu={
            menu && {
              label: menu.label,
              // The list goes first: a menu beside it would close it, and
              // stand at a row that is no longer there.
              open: (r) => {
                after.current = () => from.current && menu.open(r, from.current);
                onClose();
              },
            }
          }
        />
      )}
    </EditorPanel>
  );
}
