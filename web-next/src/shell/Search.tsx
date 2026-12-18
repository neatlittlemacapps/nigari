import { useEffect, useMemo, useRef, useState } from 'react';
import { api, type PageMeta, type SearchResult, type Workspace } from '../api';
import { t } from '../i18n';
import { settings } from '../settings';
import { SearchBox, type SearchRow } from '../ui/SearchBox';
import { pageGlyph } from './pageGlyph';

// The search box (spec 034, T031; mockup C4), opened by Ctrl+K / ⌘K and by
// Search in the sidebar. A chunk of its own, loaded the first time it opens.
//
// Empty, it lists the pages opened last (nigari-recents, the list web/ keeps
// too); typed, the pages across the person's workspaces whose text matches,
// as the server ranks them. Each row names its workspace, since the results
// come from all of them, then the passage that matched. The workspace and
// the page's kind come from the pages the shell keeps: the search answers
// with neither.
//
// Typing waits 150 ms before it asks, and an answer to an older query is
// dropped, so a slow answer never replaces a newer one (as web/ does).

export type SearchProps = {
  open: boolean;
  onClose: () => void;
  /** Letters typed after it was asked for and before its field had the
   *  focus (the shell holds them): the start of the query. */
  typedAhead: string;
  /** Only for the stand-in the shell shows when this chunk did not load. */
  onUnavailable?: () => void;
  pages: PageMeta[];
  workspaces: Workspace[];
  onOpen: (id: string) => void;
  touch: boolean;
};

// The server marks the matched words with \u0001 … \u0002; a row's hint is
// plain text.
const plain = (snippet: string) => snippet.replace(/[\u0001\u0002]/g, '').replace(/\s+/g, ' ').trim();

export default function Search({ open, onClose, typedAhead, pages, workspaces, onOpen, touch }: SearchProps) {
  // Mounted already open the first time (a chunk loaded on demand): the
  // letters held meanwhile are its query from the start.
  const [query, setQuery] = useState(() => (open ? typedAhead : ''));
  // The answer and the query it answers: until the answer to what is typed
  // arrives, "No results" is not said.
  const [found, setFound] = useState<{ q: string; results: SearchResult[]; failed?: boolean } | null>(null);
  const asked = useRef(0);
  // Each opening starts empty, on the recent pages. Reset while rendering
  // the opening, not in an effect after it: the box was drawn for a frame
  // with the last query and its results first (the test caught it).
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setQuery(typedAhead);
  }
  // Letters still arriving before the field took the focus.
  const [held, setHeld] = useState(typedAhead);
  if (typedAhead !== held) {
    setHeld(typedAhead);
    if (open && typedAhead) setQuery(typedAhead);
  }

  const q = query.trim();
  useEffect(() => {
    const seq = ++asked.current;
    if (!q) return;
    const timer = window.setTimeout(() => {
      api.search(q).then(
        (results) => seq === asked.current && setFound({ q, results }),
        // Not "No results": the page may well exist (code review).
        () => seq === asked.current && setFound({ q, results: [], failed: true }),
      );
    }, 150);
    return () => window.clearTimeout(timer);
  }, [q]);

  const byId = useMemo(() => new Map(pages.map((p) => [p.id, p])), [pages]);
  const wsName = useMemo(() => new Map(workspaces.map((w) => [w.id, w.name])), [workspaces]);
  const where = (p: PageMeta | undefined) => (p ? wsName.get(p.workspaceId) : undefined);

  let rows: SearchRow[];
  if (!q) {
    rows = settings.recents().flatMap((id) => {
      const p = byId.get(id);
      return p && !p.trashed ? [{ id, title: p.title || t('Untitled'), icon: pageGlyph(p), hint: where(p) }] : [];
    });
  } else {
    rows = (found?.q === q ? found.results : []).map((r) => {
      const p = byId.get(r.id);
      const hint = [where(p), plain(r.snippet)].filter(Boolean).join(' · ');
      return { id: r.id, title: r.title || t('Untitled'), icon: pageGlyph({ icon: r.icon, type: p?.type ?? 'doc' }), hint: hint || undefined };
    });
  }
  const answered = !q || found?.q === q;

  return (
    <SearchBox
      open={open}
      onClose={onClose}
      label={t('Search')}
      placeholder={t('Search all pages…')}
      query={query}
      onQueryChange={setQuery}
      rows={rows}
      onPick={(id) => {
        onClose();
        onOpen(id);
      }}
      heading={q ? undefined : t('Recently opened')}
      empty={q ? (!answered ? t('Searching…') : found?.failed ? t('The search failed. Try again.') : t('No results')) : t('No pages opened yet.')}
      touch={touch}
    />
  );
}
