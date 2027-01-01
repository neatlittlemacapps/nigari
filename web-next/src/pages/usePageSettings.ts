import { useCallback, useEffect, useRef, useState } from 'react';
import { api, type PageMeta } from '../api';
import { t } from '../i18n';
import { usePageHost } from './pageHost';

// What is set for a page rather than written in it (spec 037, T010, T011):
// whether it is private, and whether it takes the window's whole width. Both
// belong to the page, so everybody who opens it gets them.
//
// Apart from the head (usePageHead.ts), which keeps what could not be sent and
// sends it again: a page that turns private minutes after it was asked, when
// the person no longer looks, is worse than one that says it did not. Here a
// change shows at once, and is taken back with the reason if it is refused.

export type Settings = { private: boolean; fullWidth: boolean };
export type PageSettings = Settings & {
  togglePrivate: () => void;
  toggleFullWidth: () => void;
};

const settingsOf = (p: PageMeta | null | undefined): Settings => ({
  private: p?.visibility === 'private',
  // Documents only: a database uses the width of its view.
  fullWidth: p?.type === 'doc' && p.props?._fullWidth === true,
});

/** `page`: as it was read, null until then. A new object is a new reading. */
export function usePageSettings(id: string, page: PageMeta | null, say: (error: string) => void): PageSettings {
  const [since, setSince] = useState<{ of: PageMeta | null; patch: Partial<Settings> }>({ of: page, patch: {} });
  const latest = useRef(page);
  latest.current = page;
  const add = useCallback((patch: Partial<Settings>) => {
    const of = latest.current;
    setSince((s) => ({ of, patch: s.of === of ? { ...s.patch, ...patch } : patch }));
  }, []);
  const now = { ...settingsOf(page), ...(since.of === page ? since.patch : {}) };

  // Changed elsewhere: as a newer page list has it. Held against what shows
  // here, not against the list before: that one may never have had this
  // person's own change, and then somebody undoing it looked like nothing.
  // Not a list that came while a change is on its way, which may be from
  // before it; the change brings a list of its own.
  const [sending, setSending] = useState(0);
  const listed = usePageHost().listed(id);
  const seen = useRef(listed);
  const shown = useRef(now);
  shown.current = now;
  useEffect(() => {
    const was = seen.current;
    seen.current = listed;
    if (sending || !was || !listed || was === listed) return;
    const there = settingsOf(listed);
    if (there.private !== shown.current.private) add({ private: there.private });
    if (there.fullWidth !== shown.current.fullWidth) add({ fullWidth: there.fullWidth });
  }, [listed, sending, add]);

  // One after the other: pressed twice, the second has to arrive last.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const set = (patch: Partial<Settings>, back: Partial<Settings>, send: () => Promise<unknown>, failed: string) => {
    say('');
    add(patch);
    setSending((n) => n + 1);
    queue.current = queue.current
      .then(send)
      .catch((e: unknown) => {
        add(back);
        say(`${failed}: ${(e instanceof Error && e.message) || t('Something went wrong. Try again.')}`);
      })
      .then(() => setSending((n) => n - 1));
  };
  return {
    ...now,
    togglePrivate: () => set({ private: !now.private }, { private: now.private }, () => api.setVisibility(id, now.private ? 'workspace' : 'private'), t('Visibility not saved')),
    // null takes the value away: the normal width is no value at all, as web/
    // leaves it.
    toggleFullWidth: () => set({ fullWidth: !now.fullWidth }, { fullWidth: now.fullWidth }, () => api.setValue(id, '_fullWidth', now.fullWidth ? null : true), t('Page width not saved')),
  };
}
