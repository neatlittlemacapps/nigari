import { useEffect, useRef, useState } from 'react';
import { navigate, pagePath } from '../router';
import { settings } from '../settings';
import { closed, cycled, opened, openedBeside, readTabState } from './tabs';

// The document tabs (spec 034, US8, T037): the pages a person has open, in
// order, kept in nigari-tabs and in each history entry as web/ keeps them
// (tabs.ts). The address is what is on screen; the tabs follow it. Every way
// a page is opened (the tree, search, a link in a page, a workspace switch)
// goes through the address, so the tabs are worked out here, once, when it
// changes, not at each of those places:
// - an entry that carries tabs for this page (back, forward, a reload) gives
//   them back as they were;
// - any other opening is `opened`: the page's tab, or the tab on screen
//   becomes this page.
// The entry is then written with the tabs, so going back to it restores
// them. Kept on a phone too (the tabs are the person's, whichever screen),
// but shown only where there is room (Shell).

export type Tabs = {
  tabs: string[];
  /** "Open in new tab": beside the tab on screen, and opened. */
  openBeside: (id: string) => void;
  close: (id: string) => void;
  /** Ctrl+Alt+→ / ←: false when there is nowhere to go. */
  cycle: (step: 1 | -1) => boolean;
};

/** `went`: whether a tab's page is gone (the shell knows the pages). */
export function useTabs(current: string | undefined, went: (id: string) => boolean): Tabs {
  const active = current ?? null;
  const [tabs, setTabs] = useState<string[]>(() => {
    const kept = readTabState(history.state);
    if (kept && kept.active === active) return kept.tabs;
    const seed = settings.tabs();
    return active && !seed.includes(active) ? [...seed, active] : seed;
  });
  const tabsNow = useRef(tabs);
  tabsNow.current = tabs;
  const was = useRef<string | null>(active);

  useEffect(() => {
    const kept = readTabState(history.state);
    const next = kept && kept.active === active ? kept.tabs : active ? opened(tabsNow.current, was.current, active) : tabsNow.current;
    was.current = active;
    tabsNow.current = next;
    setTabs(next);
    history.replaceState({ tabs: next, active }, '', location.href);
  }, [active]);

  useEffect(() => settings.setTabs(tabs), [tabs]);

  // A page that went (to the trash here, by an agent, in another window;
  // deleted for good) loses its tab, as web/'s does when found gone.
  const gone = tabs.filter(went);
  useEffect(() => {
    if (!gone.length) return;
    const next = tabsNow.current.filter((t) => !gone.includes(t));
    tabsNow.current = next;
    setTabs(next);
    history.replaceState({ tabs: next, active }, '', location.href);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gone.join()]);

  const show = (next: string[], id: string | null, replace: boolean) => {
    tabsNow.current = next;
    setTabs(next);
    const path = id ? pagePath(id) : '/';
    if (path === location.pathname) history.replaceState({ tabs: next, active: id }, '', location.href);
    else navigate(path, replace, { tabs: next, active: id });
  };

  return {
    tabs,
    openBeside: (id) => show(openedBeside(tabsNow.current, active, id), id, false),
    // web/ replaces the entry: a closed tab is not a step back.
    close: (id) => {
      const after = closed(tabsNow.current, active, id);
      show(after.tabs, after.active, true);
    },
    cycle: (step) => {
      const id = cycled(tabsNow.current, active, step);
      if (!id) return false;
      navigate(pagePath(id));
      return true;
    },
  };
}
