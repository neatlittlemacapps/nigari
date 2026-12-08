import { HUE_ORDER, type Hue } from './hues';

// A symbol a person picks with IconPicker, as it is stored: an emoji, or an
// icon in the page icon's form, "lucide:Name" or "lucide:Name:<hue>"
// (web/src/pageIcon.tsx). A hue name is also a CSS colour, so web/'s PageIcon
// draws the same reference. Kept apart from the component so
// scripts/check-editor.mjs can test it without a browser.

export const isHue = (v: unknown): v is Hue => typeof v === 'string' && (HUE_ORDER as readonly string[]).includes(v);

export type ParsedSymbol = { kind: 'emoji'; emoji: string } | { kind: 'icon'; name: string; hue?: Hue } | { kind: 'none' };

/** What a stored symbol is. A hex colour from a page icon picked in web/ has
 *  no hue here: the icon is drawn in the text colour rather than in a colour
 *  that is not a token. */
export function parseSymbol(raw: unknown): ParsedSymbol {
  if (typeof raw !== 'string' || raw === '') return { kind: 'none' };
  // A page icon can also be an uploaded picture or an MDI icon (web/src/
  // pageIcon.tsx); neither is drawn here yet, and neither is text to show.
  if (/^(\/|https?:|data:|mdi:)/.test(raw)) return { kind: 'none' };
  if (raw.startsWith('lucide:')) {
    const [, name, colour] = raw.split(':');
    return name ? { kind: 'icon', name, hue: isHue(colour) ? colour : undefined } : { kind: 'none' };
  }
  return { kind: 'emoji', emoji: raw };
}

/** The stored form of an icon. */
export function iconRef(name: string, hue?: Hue): string {
  return hue ? `lucide:${name}:${hue}` : `lucide:${name}`;
}
