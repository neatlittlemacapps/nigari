import type { Hue } from '../ui/hues';
import { isHue } from '../ui/symbol';

// What a callout stores and how it is read (spec 033, T046; data-model.md:
// `callout`, "tone, emoji kept"). Kept apart from the block so
// scripts/check-editor.mjs can test it without a browser.
//
// `emoji` is the symbol (ui/symbol.ts: an emoji, or "lucide:Name[:hue]").
// `tone` is the background, one of the hues. A callout from web/ has no
// tone: web/ coloured it by its emoji (web/src/blocks.tsx, CALLOUT_TONES), so
// it reads that colour until a person picks one, and a converted callout
// opens looking as it did. Reading never writes a field (research R7).

/** web/'s colour for each of its callout emoji, as a hue. */
const EMOJI_TONE: Record<string, Hue> = {
  '⚠️': 'yellow',
  '❗': 'red',
  '✅': 'green',
  '🔥': 'orange',
  'ℹ️': 'blue',
};

/** web/'s symbol for a callout that has none. */
export const DEFAULT_SYMBOL = '💡';

/** What "no colour" is stored as once a person picked it: a tone left out
 *  would fall back to the emoji's colour, and the choice would not hold. */
export const NO_TONE = 'none';

/** The background a callout is drawn with: its own tone, else web/'s colour
 *  for its emoji, else none (the plain raised surface). */
export function calloutTone(el: { tone?: unknown; emoji?: unknown }): Hue | undefined {
  if (isHue(el.tone)) return el.tone;
  if (el.tone === NO_TONE) return undefined;
  return typeof el.emoji === 'string' ? EMOJI_TONE[el.emoji] : undefined;
}

/** The symbol shown: the stored one, or web/'s default when there is none.
 *  "Remove symbol" stores an empty string, which shows none. */
export function calloutSymbol(el: { emoji?: unknown }): string {
  if (el.emoji === undefined || el.emoji === null) return DEFAULT_SYMBOL;
  return typeof el.emoji === 'string' ? el.emoji : DEFAULT_SYMBOL;
}
