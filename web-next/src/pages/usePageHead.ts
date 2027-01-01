import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { HeadPatch, PageMeta } from '../api';
import { usePageHost } from './pageHost';
import { changeHead, headTrouble, listenHeads, unsavedHead } from './unsavedHead';

// A page's head as it is drawn (spec 037, T004): what the server gave, what
// changed there since, and over both what this person changed and the server
// has not confirmed (unsavedHead.ts).
//
// A change from elsewhere shows at once, in the page list's answer or a row's
// own, except in a field this person is typing in or has not saved yet: their
// words win, as in web/ (followTitle).

export type HeadValues = Required<HeadPatch>;
export type PageHead = HeadValues & {
  /** '' until the page is read. */
  /** Where it is now: a page can move to another while it is open. */
  workspaceId: string;
  change: (patch: HeadPatch) => void;
  /** The page's title changed elsewhere (a row, in its table). */
  follow: (title: string) => void;
  /** The field being typed in, or null. */
  typing: (field: keyof HeadPatch | null) => void;
  /** What was just put there or taken away: the button that did it had the
   *  focus and is gone, so what stands in its place takes it. */
  moved: Moved;
  move: (what: Moved) => void;
  /** The description was asked for, and nothing is written yet: its field shows
   *  empty. */
  describing: boolean;
  /** Offers the field, or takes the description away with it. */
  describe: (on: boolean) => void;
  /** As above, and leaves what is written. */
  setDescribing: (on: boolean) => void;
  /** What went wrong with an upload, or with something set for the page; said
   *  until something is changed. */
  error: string;
  /** In its place, that something was done: an earlier version is back. */
  note: string;
  say: (text: string, note?: boolean) => void;
  /** Not sent, and tried again. */
  stuck: boolean;
  /** Why something was refused; '' when nothing was. */
  why: string;
};

type Moved = 'icon' | 'cover' | null;

const FIELDS = ['title', 'icon', 'cover', 'description', 'tags'] as const;
const NONE: HeadValues = { title: '', icon: '', cover: '', description: '', tags: [] };
const valuesOf = (p: PageMeta | null): HeadValues => (p ? { title: p.title, icon: p.icon, cover: p.cover ?? '', description: p.description ?? '', tags: p.tags ?? [] } : NONE);
const same = (a: unknown, b: unknown) => (Array.isArray(a) && Array.isArray(b) ? a.join('\n') === b.join('\n') : a === b);

/** `page`: as it was read, null until then. A new object is a new reading. */
export function usePageHead(id: string, page: PageMeta | null): PageHead {
  const host = usePageHost();
  const [since, setSince] = useState<{ of: PageMeta | null; patch: HeadPatch }>({ of: page, patch: {} });
  const [, again] = useReducer((n: number) => n + 1, 0);
  const now = useRef({ page, typing: null as keyof HeadPatch | null, missed: {} as HeadPatch });
  now.current.page = page;
  const add = useCallback((patch: HeadPatch) => {
    const of = now.current.page;
    setSince((s) => ({ of, patch: s.of === of ? { ...s.patch, ...patch } : patch }));
  }, []);
  useEffect(
    () =>
      listenHeads({
        changed: (which) => which === id && again(),
        saved: (which, patch) => which === id && add(patch),
      }),
    [id, add],
  );

  /** What changed elsewhere, but for what is this person's to say. */
  const take = useCallback(
    (patch: HeadPatch) => {
      const mine = unsavedHead(id);
      // In a field that has the focus it waits until that is left.
      const { typing, missed } = now.current;
      if (typing && patch[typing] !== undefined) now.current.missed = { ...missed, [typing]: patch[typing] };
      const news = Object.entries(patch).filter(([f]) => mine[f as keyof HeadPatch] === undefined && typing !== f);
      if (news.length) add(Object.fromEntries(news));
    },
    [id, add],
  );
  const listed = host.listed(id);
  const seen = useRef(listed);
  useEffect(() => {
    const was = seen.current;
    seen.current = listed;
    // Only what changed while this is open: the page was read after the list.
    if (!was || !listed || was === listed) return;
    const [a, b] = [valuesOf(was), valuesOf(listed)];
    take(Object.fromEntries(FIELDS.filter((f) => !same(a[f], b[f])).map((f) => [f, b[f]])));
  }, [listed, take]);

  const follow = useCallback((title: string) => take({ title }), [take]);
  const typing = useCallback(
    (field: keyof HeadPatch | null) => {
      const { missed } = now.current;
      now.current.typing = field;
      now.current.missed = {};
      if (Object.keys(missed).length) take(missed);
    },
    [take],
  );
  // A database inside another is a page like any: nobody shows its title as a
  // row's value, to send it again or say that it was refused.
  const database = page && page.type !== 'collection' ? host.databaseOf(page) : undefined;
  const [moved, move] = useState<Moved>(null);
  // Once: whatever takes that place later has no claim to the focus.
  useEffect(() => {
    if (moved) move(null);
  }, [moved]);
  const [said, setSaid] = useState({ text: '', note: false });
  const say = useCallback((text: string, note = false) => setSaid((s) => (s.text === text && s.note === note ? s : { text, note })), []);
  const change = useCallback(
    (patch: HeadPatch) => {
      say('');
      // Written over: what came meanwhile is older than this.
      for (const f of FIELDS) if (patch[f] !== undefined) delete now.current.missed[f];
      changeHead(id, patch, database);
    },
    [id, database, say],
  );
  const [describing, setDescribing] = useState(false);
  const describe = useCallback(
    (on: boolean) => {
      setDescribing(on);
      if (!on) change({ description: '' });
    },
    [change],
  );
  const read = useMemo(() => valuesOf(page), [page]);
  return { ...read, ...(since.of === page ? since.patch : {}), ...(page ? unsavedHead(id) : {}), workspaceId: (host.listed(id) ?? page)?.workspaceId ?? '', change, follow, typing, moved, move, describing, describe, setDescribing, error: said.note ? '' : said.text, note: said.note ? said.text : '', say,...headTrouble(id) };
}
