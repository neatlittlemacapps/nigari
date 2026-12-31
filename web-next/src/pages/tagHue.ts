import { autoTagColor } from '../../../web/src/tags';
import { isHue } from '../ui/symbol';
import type { Hue } from '../ui/hues';
import type { Tag } from '../ui/TagChips';

/** A tag colour as web/ stores it, as one of the nine hues: both have eight in
 *  common, and web/'s brown is drawn as orange, its nearest. */
export const hueOf = (colour: string): Hue => (isHue(colour) ? colour : colour === 'brown' ? 'orange' : 'gray');

/** A tag with the colour chosen for it in the workspace, or else the one its
 *  name gives it in both frontends. */
export function tagOf(name: string, colours: Readonly<Record<string, string>>): Tag {
  const chosen = colours[name.toLowerCase()] ?? '';
  const colour = chosen === 'default' ? '' : chosen;
  return { name, colour, hue: hueOf(colour || autoTagColor(name)) };
}
