// What a new option is made of, without a word of interface: the new frontend
// makes options too (spec 035, R1), and selectOptions.ts beside this one names
// the colours through web/'s own i18n, which web-next cannot load.

// The palette (stored as hex on each option so existing data and
// the chip renderer keep working unchanged).
export const OPTION_HEXES = [
  '#787774', // gray
  '#9f6b53', // brown
  '#d9730d', // orange
  '#cb912f', // yellow
  '#448361', // green
  '#337ea9', // blue
  '#9065b0', // purple
  '#c14c8a', // pink
  '#d44c47', // red
];

let idc = 0;

// optionSlug derives a stable id from a name, suffixing to avoid collisions with
// existing options (e.g. "In Progress" vs "in-progress" both slug to the same).
export function optionSlug(name: string, existing: { id: string }[]): string {
  let oid =
    name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `o${++idc}`;
  while (existing.some((o) => o.id === oid)) oid += '_';
  return oid;
}
