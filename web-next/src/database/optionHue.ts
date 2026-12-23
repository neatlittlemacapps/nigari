import type { Hue } from '../ui/hues';

// An option's colour, stored as a hex value (web/src/selectOptions.ts), as one
// of the nine hues the design system has in light and dark. The stored value
// is never changed. A hue has no brown: it is drawn as orange, its nearest.
// An agent may store any hex, so whatever is not in the palette goes to the
// hue it is nearest to by angle, and a colour with next to no colour in it,
// or none stored, to grey.

const NAMED: Record<string, Hue> = {
  '#787774': 'gray',
  '#9f6b53': 'orange',
  '#d9730d': 'orange',
  '#cb912f': 'yellow',
  '#448361': 'green',
  '#337ea9': 'blue',
  '#9065b0': 'purple',
  '#c14c8a': 'pink',
  '#d44c47': 'red',
};

const ANGLES: [number, Hue][] = [
  [0, 'red'],
  [25, 'orange'],
  [48, 'yellow'],
  [130, 'green'],
  [178, 'teal'],
  [212, 'blue'],
  [272, 'purple'],
  [325, 'pink'],
  [360, 'red'],
];

export function optionHue(color: string | undefined): Hue {
  const hex = (color ?? '').trim().toLowerCase();
  if (NAMED[hex]) return NAMED[hex];
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(hex);
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/.exec(short ? `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}` : hex);
  if (!m) return 'gray';
  const [r, g, b] = [m[1], m[2], m[3]].map((x) => parseInt(x, 16));
  const max = Math.max(r, g, b);
  const spread = max - Math.min(r, g, b);
  if (spread < 24) return 'gray';
  const sector = max === r ? ((g - b) / spread + 6) % 6 : max === g ? (b - r) / spread + 2 : (r - g) / spread + 4;
  const angle = sector * 60;
  return ANGLES.reduce((best, x) => (Math.abs(x[0] - angle) < Math.abs(best[0] - angle) ? x : best))[1];
}
