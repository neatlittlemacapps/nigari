import { useEffect, useState } from 'react';
import type { LucideIcon } from 'lucide-react';

// web/'s curated Lucide set (web/src/lucideSet.ts, about 380 icons), the one
// page icons are picked from, loaded as a chunk of its own the first time an
// icon is drawn or the picker opens: about 31 KB gzip that a page without an
// icon never fetches. Shared with web/ rather than copied, so a page icon and
// a callout icon are picked from one list.

type Set = { icons: Record<string, LucideIcon>; names: string[] };
let loaded: Set | null = null;
let loading: Promise<Set> | null = null;

function load(): Promise<Set> {
  if (loaded) return Promise.resolve(loaded);
  loading ??= import('../../../web/src/lucideSet').then(
    (m) => (loaded = { icons: m.LUCIDE_SET, names: m.LUCIDE_NAMES }),
    (e) => {
      loading = null; // a later draw tries again (a chunk gone after a deploy)
      throw e;
    },
  );
  return loading;
}

/** The set once it is in; null until then (an icon keeps its place empty).
 *  Fetched only when wanted: an emoji or a picture as an icon has no use for
 *  it, and it held up the page's text (spec 037, T008). */
export function useLucide(want: boolean): Set | null {
  const [set, setSet] = useState(loaded);
  useEffect(() => {
    if (set || !want) return;
    let live = true;
    load().then(
      (s) => live && setSet(s),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [set, want]);
  // Loaded since this was drawn: no first draw without it.
  return set ?? (want ? loaded : null);
}
