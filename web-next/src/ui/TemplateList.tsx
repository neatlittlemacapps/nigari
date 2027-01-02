import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cva } from 'class-variance-authority';
import { TagChips, type Tag } from './TagChips';

// The templates of a gallery (spec 037, T028), each a card as web/'s gallery
// draws it: its icon, its title, a line of what it is for (cut at the edge, as
// NoteList's), and its tags. The one shown beside the list is marked.
//
// One Tab stop. The arrow keys, Home and End go through them, and with
// `follow` show each one on the way: beside the list. Without it (a phone,
// where a template takes the list's place) Enter does.
//
// Not VersionList, whose rows are one line under their days, nor NoteList,
// whose cards are links to pages.
//
// Owns its look: no className or style from where it is used.

export type TemplateCard = {
  id: string;
  /** Already translated where it is a placeholder ("Untitled"). */
  title: string;
  icon: ReactNode;
  description?: string;
  tags: readonly Tag[];
};

export type TemplateListProps = {
  /** The list's name, read out. Already translated. */
  label: string;
  templates: readonly TemplateCard[];
  current?: string;
  onPick: (id: string) => void;
  /** An arrow key shows what it comes to. */
  follow?: boolean;
  /** On a phone: a finger's room. */
  touch?: boolean;
};

const card = cva(
  [
    'flex w-full cursor-pointer items-start gap-150 rounded-md px-100 text-left font-sans text-text-default',
    'focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus',
  ],
  {
    variants: {
      on: { true: 'bg-accent-soft', false: 'bg-transparent hover:bg-hover' },
      touch: { true: 'min-h-button-height-finger py-150', false: 'py-100' },
    },
  },
);

export function TemplateList({ label, templates, current, onPick, follow, touch = false }: TemplateListProps) {
  const ref = useRef<HTMLUListElement>(null);
  const stop = templates.some((p) => p.id === current) ? current : templates[0]?.id;
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const list = [...(ref.current?.querySelectorAll('button') ?? [])];
    const at = list.indexOf(document.activeElement as HTMLButtonElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: list.length - 1 }[e.key];
    if (to === undefined || at < 0) return;
    e.preventDefault();
    if (!list[to]) return;
    list[to].focus();
    if (follow) onPick(templates[to].id);
  };
  return (
    <ul ref={ref} aria-label={label} onKeyDown={onKeyDown} className="m-0 flex list-none flex-col gap-50 p-0">
      {templates.map((p) => (
        <li key={p.id}>
          <button type="button" tabIndex={p.id === stop ? 0 : -1} aria-current={p.id === current || undefined} className={card({ on: p.id === current, touch })} onClick={() => onPick(p.id)}>
            <span aria-hidden="true" className="flex size-button-height-xs shrink-0 items-center justify-center">
              {p.icon}
            </span>
            <span className="flex w-full min-w-0 flex-col gap-50">
              <span className="text-sm font-button break-words">{p.title}</span>
              {p.description && (
                <span title={p.description} className="truncate text-sm text-text-muted">
                  {p.description}
                </span>
              )}
              {p.tags.length > 0 && (
                <span className="flex flex-wrap gap-50">
                  <TagChips tags={p.tags} />
                </span>
              )}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
