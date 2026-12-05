// Translation for the second frontend (spec 031), on the contract of
// web/src/i18n.ts: the English source text is the key, so a missing
// translation shows a correct English sentence, never an identifier. The
// plural helpers and the format preferences come when a screen needs them.
//
// Its own catalogues, not web/'s: web/ is removed at the switch (#1214), and
// web/'s catalogue holds thousands of strings this one does not use.
// web/scripts/check-i18n.mjs --dir checks these with web/'s rules.

const LOCALES = new Set(['en', 'de', 'es', 'nl']);

type Catalog = Record<string, string>;

const files = import.meta.glob<{ default: Catalog }>('./locales/*.json');

let catalog: Catalog = {};

/** Translate a source string; `{name}` placeholders are filled from vars. */
export function t(source: string, vars?: Record<string, string | number>): string {
  const s = catalog[source] ?? source;
  return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s;
}

/** The account's language when it chose one, else the browser's, else English. */
export function pickLanguage(chosen?: string): string {
  if (chosen && LOCALES.has(chosen)) return chosen;
  for (const tag of navigator.languages ?? [navigator.language]) {
    const base = tag.split('-')[0];
    if (LOCALES.has(base)) return base;
  }
  return 'en';
}

/** Load a language's catalogue. English has none: the source is English. */
export async function loadLanguage(lang: string): Promise<void> {
  const load = files[`./locales/${lang}.json`];
  catalog = load ? (await load()).default : {};
  document.documentElement.lang = lang;
}
