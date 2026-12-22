// The document tabs' rules (spec 034, US8, FR-017): pure, so
// scripts/check-tabs.mjs can hold them to web/'s behaviour (web/src/App.tsx,
// navigate, openInNewTab, closeTab, cycleTab). The shell keeps the list in
// nigari-tabs with web/'s shape, a JSON list of page ids, and each history
// entry carries { tabs, active }, the state web/ writes, so back and forward
// restore the tabs as they were in either frontend.

/** What a history entry holds; null on an entry neither frontend wrote. */
export type TabState = { tabs: string[]; active: string | null };

export function readTabState(state: unknown): TabState | null {
  if (!state || typeof state !== 'object') return null;
  const s = state as { tabs?: unknown; active?: unknown };
  if (!Array.isArray(s.tabs)) return null;
  return {
    tabs: s.tabs.filter((x): x is string => typeof x === 'string'),
    active: typeof s.active === 'string' ? s.active : null,
  };
}

/** A page opened in place: its tab if it has one; else it takes the place of
 *  the tab on screen, as a link followed in a browser tab does; else, with no
 *  tab on screen, it is added at the end. */
export function opened(tabs: string[], was: string | null, id: string): string[] {
  if (tabs.includes(id)) return tabs;
  if (was && tabs.includes(was)) return tabs.map((t) => (t === was ? id : t));
  return [...tabs, id];
}

/** "Open in new tab": right after the tab on screen, or at the end. */
export function openedBeside(tabs: string[], was: string | null, id: string): string[] {
  if (tabs.includes(id)) return tabs;
  const i = was ? tabs.indexOf(was) : -1;
  return i < 0 ? [...tabs, id] : [...tabs.slice(0, i + 1), id, ...tabs.slice(i + 1)];
}

/** A tab closed, and what is on screen after: the same page if another tab
 *  was closed; else the tab that slides into its place, else the one before,
 *  else none (the home screen). */
export function closed(tabs: string[], active: string | null, id: string): TabState {
  const i = tabs.indexOf(id);
  if (i < 0) return { tabs, active };
  const next = tabs.filter((t) => t !== id);
  return { tabs: next, active: active === id ? (next[i] ?? next[i - 1] ?? null) : active };
}

/** Ctrl+Alt+→ (1) or ← (-1): the next tab round the row; null with fewer than
 *  two, so the keys go where they were going. From no tab (home), → is the
 *  first and ← the last (code review: ← took the one before the last, as
 *  web/'s cycleTab still does). */
export function cycled(tabs: string[], active: string | null, step: 1 | -1): string | null {
  if (tabs.length < 2) return null;
  const i = active ? tabs.indexOf(active) : -1;
  if (i < 0) return step === 1 ? tabs[0] : tabs[tabs.length - 1];
  return tabs[(i + step + tabs.length) % tabs.length];
}
