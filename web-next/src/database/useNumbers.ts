import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AggResult } from '../../../web/src/chartLayout';
import { api, type ChartRequest } from '../api';
import { reason } from './unsent';
import { useLive } from './useDatabase';

// A chart's numbers, live (spec 036, T041): computed by the server over the
// rows its filters let through, and again after a change to the database.

export type Numbers<T> = {
  /** The last answer, and what was drawn when it was asked for; null until
   *  there is one. It stays while the next is on its way, and when that fails. */
  answer: { result: AggResult; for: T; current: boolean } | null;
  /** Why the last request failed. */
  failed: string | null;
  reload: () => void;
};

/** `ask` null: there is nothing to ask. `of` is what the request comes from. */
export function useNumbers<T>(id: string, ask: ChartRequest | null, of: T): Numbers<T> {
  const key = ask && JSON.stringify(ask);
  const [answer, setAnswer] = useState<{ key: string; result: AggResult; for: T } | null>(null);
  const [failed, setFailed] = useState<{ key: string; why: string } | null>(null);
  const epoch = useRef(0);
  const from = useRef(of);
  from.current = of;

  const load = useCallback(async () => {
    const mine = ++epoch.current;
    if (!key) return;
    const was = from.current;
    try {
      const result = await api.aggregate(id, JSON.parse(key) as ChartRequest);
      if (mine !== epoch.current) return;
      // The same numbers again lay nothing out anew.
      setAnswer((cur) => (cur?.key === key && JSON.stringify(cur.result) === JSON.stringify(result) ? cur : { key, result, for: was }));
      setFailed(null);
    } catch (err) {
      if (mine === epoch.current) setFailed({ key, why: reason(err) });
    }
  }, [id, key]);
  useEffect(() => {
    void load();
    return () => void epoch.current++;
  }, [load]);
  const again = useCallback(() => void load(), [load]);
  useLive(id, again);

  return {
    answer: useMemo(() => key && answer && { result: answer.result, for: answer.for, current: answer.key === key }, [answer, key]) || null,
    failed: key && failed?.key === key ? failed.why : null,
    reload: again,
  };
}
