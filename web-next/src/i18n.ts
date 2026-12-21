// Translation for the second frontend (spec 031), on the contract of
// web/src/i18n.ts: the English source text is the key, so a missing
// translation shows a correct English sentence, never an identifier. The
// format preferences come when a screen needs them; plural() came with the
// database embed's row count (slice 3).
//
// Its own catalogues, not web/'s: web/ is removed at the switch (#1214), and
// web/'s catalogue holds thousands of strings this one does not use.
// web/scripts/check-i18n.mjs --dir checks these with web/'s rules.

/** The languages the interface is in, each named in itself (web/'s names):
 *  a person who cannot read the current one still finds their own. */
export const LANGUAGES: Record<string, string> = {
  en: 'English',
  de: 'Deutsch',
  es: 'Español',
  nl: 'Nederlands',
}; // i18n-ok: each language's own name, the same in every interface language
const LOCALES = new Set(Object.keys(LANGUAGES));

type Catalog = Record<string, string | Partial<Record<Intl.LDMLPluralRule, string>>>;

const files = import.meta.glob<{ default: Catalog }>('./locales/*.json');

let catalog: Catalog = {};

/** Translate a source string; `{name}` placeholders are filled from vars. */
export function t(source: string, vars?: Record<string, string | number>): string {
  const hit = catalog[source];
  const s = typeof hit === 'string' ? hit : source;
  return vars ? fill(s, vars) : s;
}

/** Translate a counted string, as web/'s plural(): `other` is the key, and
 *  the catalogue holds a form per plural category of the language, which
 *  Intl.PluralRules picks (German two, Polish three). */
export function plural(n: number, one: string, other: string, vars?: Record<string, string | number>): string {
  const hit = catalog[other];
  let s: string;
  if (hit && typeof hit === 'object') s = hit[new Intl.PluralRules(document.documentElement.lang || 'en').select(n)] ?? hit.other ?? other;
  else if (typeof hit === 'string') s = hit;
  else s = n === 1 ? one : other;
  return fill(s, { n, ...vars });
}

/** {name} placeholders; an unknown name stays standing, so a typo shows. */
function fill(s: string, vars: Record<string, string | number>): string {
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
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
export async function loadLanguage(lang: string, still: () => boolean = () => true): Promise<void> {
  // The last call wins: an earlier one whose catalogue arrives later is
  // dropped, rather than putting its language back; and so is one whose
  // caller no longer wants it (`still`: the person signed out meanwhile).
  const mine = ++loads;
  const load = files[`./locales/${lang}.json`];
  const next = load ? (await load()).default : {};
  if (mine !== loads || !still()) return;
  catalog = next;
  document.documentElement.lang = lang;
}
let loads = 0;
