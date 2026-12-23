// How a link to a page opens, wherever it is clicked — a row in a table, a card
// on a board, a note in the notes column. It is the sidebar's rule, in one
// place so no view can spell it differently: a plain click navigates the tab
// you are in (the way a browser tab works), while ⌘-click (Ctrl-click on
// Windows and Linux) and the middle button add a tab beside the active one.
//
// The rule alone, with no React and no stored preference: both frontends
// import it (spec 035, R1). web/'s context and preference are in pageOpen.ts.
//
// `onOpenInNewTab` is optional because a view can be rendered without one — an
// embedded collection reaches it through the editor's context, but a bare
// component in a test may not. Plain navigation is then the honest fallback.

import { rowOpenAction, type PeekMode, type ViewOpenIn } from './peek';

export type PageOpeners = {
  onNavigate: (id: string) => void;
  onOpenInNewTab?: (id: string) => void;
};

const open = (id: string, o: PageOpeners) => (o.onOpenInNewTab ?? o.onNavigate)(id);

/** A click, with or without ⌘/Ctrl. */
export function openPage(
  e: { metaKey?: boolean; ctrlKey?: boolean },
  id: string,
  o: PageOpeners,
): void {
  if (e.metaKey || e.ctrlKey) open(id, o);
  else o.onNavigate(id);
}

/** The middle button, which a browser reports on `auxclick` — as every button
 *  but the left one — rather than as a `click`. */
export function openPageAux(
  e: { button?: number; preventDefault: () => void },
  id: string,
  o: PageOpeners,
): void {
  if (e.button !== 1) return;
  e.preventDefault();
  open(id, o);
}

/** A view's open setting, and the way to open a peek. */
export type RowOpenCtx = { openIn?: ViewOpenIn | string; onPeek?: (id: string, mode: PeekMode) => void };

/** A click on a database row (peek.ts decides), given what the caller knows:
 *  whether the account opens rows in a new tab, and whether the screen has
 *  room beside the view. */
export function openRow(
  e: { metaKey?: boolean; ctrlKey?: boolean },
  id: string,
  o: PageOpeners,
  view: RowOpenCtx,
  { newTab, wide }: { newTab: boolean; wide: boolean },
): void {
  const action = rowOpenAction(e, view.openIn, newTab, wide);
  if ((action === 'side' || action === 'center') && view.onPeek) view.onPeek(id, action);
  else if (action === 'new_tab') open(id, o);
  else o.onNavigate(id);
}
