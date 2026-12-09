// The nine hues a person can colour something with (spec 033, T046): the
// data palette's, so a callout and a tag of one colour match. Each has a
// wash (color.tint.<hue>, behind a block) and an ink (color.data.<hue>.strong,
// an icon or a swatch: 3:1 on the surfaces). The classes are written out
// whole so Tailwind finds them in this file.

export type Hue = 'gray' | 'red' | 'orange' | 'yellow' | 'green' | 'teal' | 'blue' | 'purple' | 'pink';

export const HUE_ORDER: readonly Hue[] = ['gray', 'red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink'];

export const tintClass: Record<Hue, string> = {
  gray: 'bg-tint-gray',
  red: 'bg-tint-red',
  orange: 'bg-tint-orange',
  yellow: 'bg-tint-yellow',
  green: 'bg-tint-green',
  teal: 'bg-tint-teal',
  blue: 'bg-tint-blue',
  purple: 'bg-tint-purple',
  pink: 'bg-tint-pink',
};

export const inkClass: Record<Hue, string> = {
  gray: 'text-data-gray-strong',
  red: 'text-data-red-strong',
  orange: 'text-data-orange-strong',
  yellow: 'text-data-yellow-strong',
  green: 'text-data-green-strong',
  teal: 'text-data-teal-strong',
  blue: 'text-data-blue-strong',
  purple: 'text-data-purple-strong',
  pink: 'text-data-pink-strong',
};

export const inkFillClass: Record<Hue, string> = {
  gray: 'bg-data-gray-strong',
  red: 'bg-data-red-strong',
  orange: 'bg-data-orange-strong',
  yellow: 'bg-data-yellow-strong',
  green: 'bg-data-green-strong',
  teal: 'bg-data-teal-strong',
  blue: 'bg-data-blue-strong',
  purple: 'bg-data-purple-strong',
  pink: 'bg-data-pink-strong',
};
