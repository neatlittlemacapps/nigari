// Opening pages in this frontend: the rule for a click is pageClick.ts, which
// both frontends import (spec 035, R1); here are the React context and the
// account's preference it is asked with.

import { createContext, useCallback, useContext } from 'react';
import { getPrefs } from './i18n';
import { openRow, type PageOpeners, type RowOpenCtx } from './pageClick';
import { WIDE_QUERY } from './peek';

export * from './pageClick';

// ---- collection rows ----

// Rows follow the sidebar rule: a plain click navigates the current tab,
// ⌘/Ctrl (or the middle button) adds a tab beside it. The account can opt
// into always opening rows in a new tab instead (server prefs, default off);
// the modifier then changes nothing, exactly as in a browser.
//
// A view can choose a peek instead (spec 007): the row opens beside the view.
// What a click does is decided in peek.ts, one rule for every kind of view.
export const collectionRowNewTab = (): boolean => getPrefs().openRowsNewTab === 'on';

/** The view whose rows are being clicked: its open setting and the way to
 *  open a peek. CollectionView provides it around the view it renders, so the
 *  table, the board, the list, the gallery, the calendar and the timeline all
 *  read the same answer without each passing it down. */
export const RowOpenContext = createContext<RowOpenCtx>({});

const wideScreen = (): boolean =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(WIDE_QUERY).matches;

/** A click on a collection row, with or without ⌘/Ctrl. */
export function openCollectionRow(
  e: { metaKey?: boolean; ctrlKey?: boolean },
  id: string,
  o: PageOpeners,
  view: RowOpenCtx = {},
): void {
  openRow(e, id, o, view, { newTab: collectionRowNewTab(), wide: wideScreen() });
}

/** openCollectionRow for the view this component is drawn in. */
export function useOpenRow(o: PageOpeners): (e: { metaKey?: boolean; ctrlKey?: boolean }, id: string) => void {
  const view = useContext(RowOpenContext);
  const { onNavigate, onOpenInNewTab } = o;
  return useCallback(
    (e, id) => openCollectionRow(e, id, { onNavigate, onOpenInNewTab }, view),
    [onNavigate, onOpenInNewTab, view],
  );
}
