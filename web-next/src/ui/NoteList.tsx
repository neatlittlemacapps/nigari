import type { MouseEvent, ReactNode } from 'react';
import { cva } from 'class-variance-authority';

// The notes of Notes mode (spec 034, US9; mockup C3), as web/'s notes list:
// each note a card with its title, its first line and when it was last
// changed, the one on screen marked. A link to its page, so a middle click
// or Ctrl+click opens it in a browser tab as any link does; a plain click is
// the app's (onOpen).
//
// Not ui/Tree: a tree's row is one line, and these carry three; nor a
// listbox, as each opens a page rather than choosing a value.
//
// Owns its look: no className or style from where it is used.

export type Note = {
  id: string;
  /** Already translated where it is a placeholder ("Untitled"). */
  title: string;
  icon?: ReactNode;
  /** Its text's start; left out when it has none. */
  line?: string;
  /** When it last changed, worded ("2 hours ago"). */
  when: string;
};

export type NoteListProps = {
  /** The list's name, read out ("Notes"). Already translated. */
  label: string;
  notes: Note[];
  current?: string;
  href: (id: string) => string;
  onOpen: (id: string) => void;
  /** Said where there is no note. Already translated. */
  empty: string;
  /** On a phone: a finger's room around each. */
  touch?: boolean;
};

const card = cva(
  [
    'flex flex-col gap-50 rounded-md px-100 text-left text-text-default no-underline hover:bg-hover',
    'focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus',
  ],
  {
    variants: {
      on: { true: 'bg-active', false: '' },
      touch: { true: 'py-150', false: 'py-100' },
    },
  },
);

export function NoteList({ label, notes, current, href, onOpen, empty, touch = false }: NoteListProps) {
  const open = (e: MouseEvent<HTMLAnchorElement>, id: string) => {
    // A modifier or another button: the browser's (a new tab, a window).
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    onOpen(id);
  };
  if (!notes.length) return <p className="m-0 px-100 py-100 text-sm text-text-muted">{empty}</p>;
  return (
    <ul aria-label={label} className="m-0 flex list-none flex-col gap-50 p-0">
      {notes.map((n) => (
        <li key={n.id}>
          <a href={href(n.id)} aria-current={n.id === current ? 'page' : undefined} className={card({ on: n.id === current, touch })} onClick={(e) => open(e, n.id)}>
            <span className="flex min-w-0 items-center gap-100 text-sm font-button">
              {n.icon && <span className="flex size-button-icon-size-sm shrink-0 items-center justify-center text-text-muted">{n.icon}</span>}
              <span className="truncate">{n.title}</span>
            </span>
            {n.line && <span className="truncate text-sm text-text-muted">{n.line}</span>}
            <span className="text-xs text-text-muted">{n.when}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
