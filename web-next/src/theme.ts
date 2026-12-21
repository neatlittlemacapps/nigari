// The theme (spec 034, US6): light, dark, or the system's. The same key and
// values web/src/App.tsx writes (spec 032, R3), so a person who switches
// frontends keeps their choice. 'light' and 'dark' set data-theme on <html>;
// 'auto' leaves it off, and tokens.css follows the system, a change to the
// system's setting included, with no listener here.
//
// A browser that refuses storage throws: the choice then lasts the visit.

export type ThemeChoice = 'light' | 'dark' | 'auto';

const KEY = 'nigari-theme';

export function themeChoice(): ThemeChoice {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(KEY);
  } catch {
    /* storage blocked: follow the system */
  }
  return saved === 'light' || saved === 'dark' ? saved : 'auto';
}

/** Puts a choice on the page, without keeping it. */
export function applyTheme(choice: ThemeChoice) {
  if (choice === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = choice;
}

/** Chosen in the user menu: applied at once and kept. */
export function setTheme(choice: ThemeChoice) {
  applyTheme(choice);
  try {
    localStorage.setItem(KEY, choice);
  } catch {
    /* storage refused: this visit only */
  }
}
