import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PropDef } from '../../../web/src/types';
import { api, ApiError, type Row } from '../api';
import { onRows } from '../live';
import type { Names, Person } from './Value';

// The names behind the ids a table shows (spec 035, T014): people, and the
// rows of the databases its relations point at. Asked once for the table, not
// once for each cell. The server leaves out a row the person may not see, so
// one that is not here is never named.

export type LoadedNames = Names & {
  /** Reads a related database again: its picker is opening. */
  refresh: (collectionId: string) => void;
  /** Why a related database's rows are not here: this person may not read it,
   *  or it is gone; or it was not reached. Undefined while it is being read. */
  failed: (collectionId: string) => 'refused' | 'unreached' | undefined;
};

const targetOf = (p: PropDef) => (p.type === 'relation' ? p.relationCollection : p.type === 'backrelation' ? p.backrelationCollection : undefined);

async function everyRow(id: string): Promise<Map<string, Row>> {
  const found = new Map<string, Row>();
  for (let offset = 0; ; ) {
    const got = await api.rows(id, [], null, 500, { offset });
    offset += got.rows.length;
    for (const r of got.rows) found.set(r.id, r);
    if (offset >= got.total || got.rows.length === 0) return found;
  }
}

export function useNames(schema: readonly PropDef[]): LoadedNames {
  const [people, setPeople] = useState<readonly Person[]>([]);
  const [rows, setRows] = useState<ReadonlyMap<string, ReadonlyMap<string, Row>>>(new Map());
  const [failures, setFailures] = useState<ReadonlyMap<string, 'refused' | 'unreached'>>(new Map());
  const wantsPeople =schema.some((p) => p.type === 'person');
  const targets = [...new Set(schema.map(targetOf).filter((x): x is string => !!x))].sort().join(' ');

  useEffect(() => {
    if (!wantsPeople) return;
    let alive = true;
    // From every workspace this person is in, as web/ does: a database moved
    // between workspaces keeps the people it names.
    void api
      .workspaces()
      .then((all) => Promise.all(all.map((w) => api.members(w.id).catch(() => []))))
      .then((lists) => {
        if (alive) setPeople([...new Map(lists.flat().map((m) => [m.userId, m])).values()]);
      })
      .catch(() => {
        /* the names stay as they are stored */
      });
    return () => {
      alive = false;
    };
  }, [wantsPeople]);

  // Reads overlap (a picker opens, a change arrives): one that ends after a
  // newer read is dropped, or it would take a new row's name away again.
  const asked = useRef(0);
  const shown = useRef(new Map<string, number>());
  const refresh = useCallback((id: string) => {
    const n = ++asked.current;
    everyRow(id).then(
      (found) => {
        if (n < (shown.current.get(id) ?? 0)) return;
        shown.current.set(id, n);
        setRows((cur) => new Map(cur).set(id, found));
      },
      // "…" stays, and the next change asks again.
      (err) => setFailures((cur) => new Map(cur).set(id, err instanceof ApiError && (err.status === 403 || err.status === 404) ? 'refused' : 'unreached')),
    );
  }, []);
  useEffect(() => {
    const ids = targets ? targets.split(' ') : [];
    const stops = ids.map((id) => {
      let timer: number | undefined;
      const soon = () => {
        window.clearTimeout(timer);
        timer = window.setTimeout(() => refresh(id), 400);
      };
      refresh(id);
      const stop = onRows(id, soon, soon);
      return () => {
        stop();
        window.clearTimeout(timer);
      };
    });
    return () => stops.forEach((stop) => stop());
  }, [targets, refresh]);

  return useMemo(
    () => ({ people, rows: (id: string) => rows.get(id) ?? null, refresh, failed: (id: string) => (rows.has(id) ? undefined : failures.get(id)) }),
    [people, rows, failures, refresh],
  );
}
