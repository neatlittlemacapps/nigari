import { useEffect, useRef, type KeyboardEvent } from 'react';
import { cva } from 'class-variance-authority';
import { Avatar, type Tone } from './Avatar';

// The versions of a page, newest first under their days (spec 037, T018;
// mockup frames 4 and 5): who, at what time, and a quiet word at the end (that
// it is the page now, or for whom an agent wrote). The one on the screen is
// marked.
//
// One Tab stop. The arrow keys, Home and End go through the versions of every
// day, and with `follow` show each one on the way: beside the list. Without it
// (a phone, where a version takes the list's place) Enter does.
//
// Not NoteList, whose rows are links to pages, nor OptionList, which picks a
// value and closes.
//
// Owns its look: no className or style from where it is used.

export type VersionRow = {
  id: string;
  /** "11:48". Already worded, as every word here. */
  time: string;
  who: string;
  tone: Tone;
  hint?: string;
};

export type VersionListProps = {
  days: { label: string; versions: VersionRow[] }[];
  current?: string;
  onPick: (id: string) => void;
  /** An arrow key shows what it comes to. */
  follow?: boolean;
  /** Takes the focus when it appears: on the current one, else the first. */
  autoFocus?: boolean;
  /** On a phone: a finger's height. */
  touch?: boolean;
};

const row = cva(
  [
    'flex w-full cursor-pointer items-center gap-150 rounded-md px-100 text-left font-sans text-sm text-text-default',
    'focus-visible:outline-(length:--focus-width) focus-visible:outline-solid focus-visible:outline-focus',
  ],
  {
    variants: {
      on: { true: 'bg-accent-soft', false: 'bg-transparent hover:bg-hover' },
      touch: { true: 'min-h-button-height-finger py-100', false: 'py-100' },
    },
  },
);

export function VersionList({ days, current, onPick, follow, autoFocus, touch = false }: VersionListProps) {
  const ref = useRef<HTMLDivElement>(null);
  const all = days.flatMap((d) => d.versions);
  const stop = all.some((v) => v.id === current) ? current : all[0]?.id;
  const buttons = () => [...(ref.current?.querySelectorAll('button') ?? [])];
  useEffect(() => {
    if (autoFocus) buttons().find((b) => b.tabIndex === 0)?.focus();
    // When it appears, and not again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const list = buttons();
    const at = list.indexOf(document.activeElement as HTMLButtonElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: list.length - 1 }[e.key];
    if (to === undefined || at < 0) return;
    e.preventDefault();
    if (!list[to]) return;
    list[to].focus();
    if (follow) onPick(all[to].id);
  };
  return (
    <div ref={ref} onKeyDown={onKeyDown} className="flex flex-col gap-200">
      {days.map((d) => (
        <section key={d.label} aria-label={d.label}>
          <h3 className="m-0 px-100 py-50 text-xs font-button text-text-muted">{d.label}</h3>
          <ul className="m-0 flex list-none flex-col p-0">
            {d.versions.map((v) => (
              <li key={v.id}>
                <button type="button" tabIndex={v.id === stop ? 0 : -1} aria-current={v.id === current || undefined} className={row({ on: v.id === current, touch })} onClick={() => onPick(v.id)}>
                  <span aria-hidden="true" className="flex">
                    <Avatar name={v.who} tone={v.tone} />
                  </span>
                  <span className="shrink-0">{v.time}</span>
                  <span className="truncate">{v.who}</span>
                  {v.hint && <span className="ml-auto truncate text-xs text-text-muted">{v.hint}</span>}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
