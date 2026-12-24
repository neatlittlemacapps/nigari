import { useCallback, useState } from 'react';

// Whether a view's filter bar is shown, kept in this browser (spec 035,
// FR-011a). Until somebody says so with the toolbar's button it shows when
// there is something in it, and then stays for the visit: taking away the last
// filter must not take the bar from under the pointer.

const KEY = 'nigari-filter-bar';

const read = (): Record<string, boolean> => {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return kept && typeof kept === 'object' ? (kept as Record<string, boolean>) : {};
  } catch {
    return {};
  }
};
/** Enough for years of views; the oldest go first. */
const MOST = 300;

/** `viewId` within its database `id`: every new database has a view "table". */
export function useBarShown(id: string, viewId: string, filled: boolean): [boolean, (shown: boolean) => void] {
  const key = `${id} ${viewId}`;
  const [chosen, setChosen] = useState(read);
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set());
  if (filled && viewId && !seen.has(viewId)) setSeen(new Set(seen).add(viewId));
  const choose = useCallback(
    (shown: boolean) => {
      // Read again: another tab may have written since.
      const { [key]: _, ...others } = read();
      const next = Object.fromEntries([...Object.entries(others), [key, shown]].slice(-MOST));
      setChosen(next);
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        /* it lasts for this visit */
      }
    },
    [key],
  );
  return [chosen[key] ?? (filled || seen.has(viewId)), choose];
}
