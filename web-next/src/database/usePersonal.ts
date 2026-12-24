import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PersonalViewState } from '../../../web/src/viewState';
import { parseOutbox } from '../../../web/src/viewStateNote';
import { outboxKey } from '../../../web/src/viewStateOutbox';
import { api } from '../api';

// What this person changed in a database's views for themselves (spec 035,
// T029): shown at once, stored a moment later on their account, as web/'s
// usePersonalViews does it, with its note for a page that goes away before the
// server has heard (web/src/viewStateOutbox.ts says why).

/** Ticking four options is four changes, and each sends the whole state. */
const SAVE_DELAY = 400;

type States = Record<string, PersonalViewState>;
export type Personal = {
  states: States;
  /** null: nothing of their own is left in that view. */
  set: (scope: string, state: PersonalViewState | null) => void;
  /** Sends what still waits; done once the server has all of it. */
  flush: () => Promise<unknown>;
};

export function usePersonal(id: string, loaded: States, onRefused: () => void): Personal {
  // What was changed here stands over what the server says, for as long as the
  // database is open: an answer may be from before the change.
  const [mine, setMine] = useState<Record<string, PersonalViewState | null>>({});
  // The newest state of each view the server has not said yes to: still in its
  // delay, in the queue, or on its way.
  const owed = useRef(new Map<string, { timer: number; state: PersonalViewState | null }>());
  const refused = useRef(onRefused);
  refused.current = onRefused;
  // One after another: an older state arriving last would win.
  const last = useRef<Promise<unknown>>(Promise.resolve());

  const send = useCallback(
    (scope: string) => {
      last.current = last.current.then(async () => {
        // The newest by now; none when it went along with a page that left.
        const it = owed.current.get(scope);
        if (!it) return;
        try {
          await api.putPersonal(id, scope, it.state);
        } catch {
          refused.current();
        }
        if (owed.current.get(scope) === it) owed.current.delete(scope);
      });
    },
    [id],
  );
  const set = useCallback(
    (scope: string, state: PersonalViewState | null) => {
      setMine((cur) => ({ ...cur, [scope]: state }));
      // A note from when this page was hidden is older than this change: the
      // next page would put the old state back.
      try {
        localStorage.removeItem(outboxKey(id));
      } catch {
        /* there is none, then */
      }
      window.clearTimeout(owed.current.get(scope)?.timer);
      owed.current.set(scope, { state, timer: window.setTimeout(() => send(scope), SAVE_DELAY) });
    },
    [id, send],
  );
  const flush = useCallback(() => {
    for (const [scope, w] of owed.current) {
      window.clearTimeout(w.timer);
      send(scope);
    }
    return last.current;
  }, [send]);

  useEffect(() => {
    // What the last page here left unsent. It is this person's latest, so it
    // goes over what the server answers; sent twice it changes nothing.
    try {
      const key = outboxKey(id);
      for (const [scope, state] of parseOutbox(localStorage.getItem(key), Date.now())) set(scope, state);
      localStorage.removeItem(key);
    } catch {
      /* storage switched off */
    }
    const leave = () => {
      if (!owed.current.size) return;
      const items = [...owed.current].map(([scope, w]) => [scope, w.state] as const);
      try {
        localStorage.setItem(outboxKey(id), JSON.stringify({ at: Date.now(), items }));
      } catch {
        /* the request below is what there is */
      }
      for (const w of owed.current.values()) window.clearTimeout(w.timer);
      // Emptied first: what still stands in the queue is older than this.
      owed.current.clear();
      // Nobody is left to tell when the page is gone.
      const sent = items.map(([scope, state]) => api.putPersonal(id, scope, state, true).catch(() => {}));
      // The page may only be hidden: its next change comes after these.
      last.current = Promise.all([last.current, ...sent]);
    };
    const hidden = () => {
      if (document.visibilityState === 'hidden') leave();
    };
    window.addEventListener('pagehide', leave);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('pagehide', leave);
      document.removeEventListener('visibilitychange', hidden);
      leave();
    };
  }, [id, set]);

  const states = useMemo(() => {
    const all: States = { ...loaded };
    for (const [scope, state] of Object.entries(mine)) {
      if (state) all[scope] = state;
      else delete all[scope];
    }
    return all;
  }, [loaded, mine]);
  return { states, set, flush };
}
