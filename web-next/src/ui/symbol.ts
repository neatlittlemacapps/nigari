import { HUE_ORDER, type Hue } from './hues';

// A symbol a person picks with IconPicker, as it is stored: an emoji, an icon
// in the page icon's form, "lucide:Name" or "lucide:Name:<hue>" (and "mdi:"
// for one of the Material set), or the address of an uploaded picture
// (web/src/pageIcon.tsx). A hue name is also a CSS colour, so web/'s PageIcon
// draws the same reference. Kept apart from the component so
// scripts/check-editor.mjs can test it without a browser.

export const isHue = (v: unknown): v is Hue => typeof v === 'string' && (HUE_ORDER as readonly string[]).includes(v);

export type ParsedSymbol = { kind: 'emoji'; emoji: string } | { kind: 'icon'; name: string; hue?: Hue } | { kind: 'material'; name: string; hue?: Hue } | { kind: 'picture'; src: string } | { kind: 'none' };

/** What a stored symbol is. A hex colour from a page icon picked in web/ has
 *  no hue here: the icon is drawn in the text colour rather than in a colour
 *  that is not a token. */
export function parseSymbol(raw: unknown): ParsedSymbol {
  if (typeof raw !== 'string' || raw === '') return { kind: 'none' };
  if (/^(\/|https?:|data:)/.test(raw)) return { kind: 'picture', src: raw };
  if (/^(lucide|mdi):/.test(raw)) {
    const [set, name, colour] = raw.split(':');
    return name ? { kind: set === 'mdi' ? 'material' : 'icon', name, hue: isHue(colour) ? colour : undefined } : { kind: 'none' };
  }
  return { kind: 'emoji', emoji: raw };
}

/** The stored form of an icon. */
export function iconRef(name: string, hue?: Hue, set: 'lucide' | 'mdi' = 'lucide'): string {
  return hue ? `${set}:${name}:${hue}` : `${set}:${name}`;
}
