// Asserts how ui/Table moves and lays out (src/ui/tableGrid.ts, spec 035
// T007, T008) and which hue an option's stored colour gets
// (src/database/optionHue.ts), and how a stored date is worded (src/format.ts).
//
//   node scripts/check-table.mjs

import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { build } = createRequire(createRequire(join(root, 'package.json')).resolve('vite'))('esbuild');
const tmp = mkdtempSync(join(tmpdir(), 'nigari-table-'));
let failed = 0;
let passed = 0;
const check = (name, got, want) => {
  const [g, w] = [JSON.stringify(got), JSON.stringify(want)];
  if (g === w) return void passed++;
  failed++;
  console.error(`FAIL ${name}\n  got  ${g}\n  want ${w}`);
};
try {
  await build({ entryPoints: [join(root, 'src/ui/tableGrid.ts'), join(root, 'src/database/optionHue.ts'), join(root, 'src/format.ts')], bundle: true, format: 'esm', outdir: tmp, outbase: join(root, 'src'), outExtension: { '.js': '.mjs' }, logLevel: 'error' });
  const { step, blocks, pairs } = await import(join(tmp, 'ui/tableGrid.mjs'));
  const { optionHue } = await import(join(tmp, 'database/optionHue.mjs'));

  const lines = [{ id: 'head', cells: 4 }, { id: 'a', cells: 4 }, { id: 'group', cells: 1 }, { id: 'b', cells: 4 }];
  const go = (line, cell, key, mod = false) => step(lines, { line, cell }, key, mod, (id) => lines.findIndex((l) => l.id === id));
  check('down', go('head', 2, 'ArrowDown'), { line: 'a', cell: 2 });
  check('down through a group header keeps the column', go('a', 2, 'ArrowDown'), { line: 'group', cell: 2 });
  check('and comes out in it', go('group', 2, 'ArrowDown'), { line: 'b', cell: 2 });
  check('up', go('b', 1, 'ArrowUp'), { line: 'group', cell: 1 });
  check('no further down', go('b', 1, 'ArrowDown'), null);
  check('no further up', go('head', 0, 'ArrowUp'), null);
  check('right, and its edge', [go('a', 2, 'ArrowRight'), go('a', 3, 'ArrowRight')], [{ line: 'a', cell: 3 }, null]);
  check('left, and its edge', [go('a', 1, 'ArrowLeft'), go('a', 0, 'ArrowLeft')], [{ line: 'a', cell: 0 }, null]);
  check('sideways in a group header goes nowhere', go('group', 2, 'ArrowRight'), null);
  check('home and end', [go('a', 2, 'Home'), go('a', 2, 'End')], [{ line: 'a', cell: 0 }, { line: 'a', cell: 3 }]);
  check('with Ctrl to the ends', [go('a', 2, 'Home', true), go('a', 2, 'End', true)], [{ line: 'head', cell: 0 }, { line: 'b', cell: 3 }]);
  check('a line that is gone', go('gone', 0, 'ArrowDown'), null);

  // Blocks: a row keeps its block, whatever is added or removed around it.
  const cut = (rows, before) => blocks([...rows], 3, (r) => r, before);
  const say = (bs) => bs.map((b) => `${b.id}:${b.rows.join('')}`);
  const first = cut('abcdefg');
  check('blocks', say(first), ['0:abc', '1:def', '2:g']);
  check('the same rows again', say(cut('abcdefg', first)), say(first));
  check('a row added at the top moves no other', say(cut('Xabcdefg', first)), ['0:Xabc', '1:def', '2:g']);
  check('nor one in the middle, or at the end', say(cut('abcXdefgY', first)), ['0:abcX', '1:def', '2:gY']);
  check('a row taken out', say(cut('bcdefg', first)), ['0:bc', '1:def', '2:g']);
  check('many at once get blocks of their own', say(cut('abcPQRSTUdefg', first)), ['0:abcPQR', '3:STU', '1:def', '2:g']);
  check('every row once when the order is another', cut('gfedcba', first).flatMap((b) => b.rows).join(''), 'gfedcba');
  check('and no block twice', new Set(cut('gfedcba', first).map((b) => b.id)).size, cut('gfedcba', first).length);
  check('pairs, a long one alone', pairs(['a', 'b', 'LONG', 'c', 'LONG2', 'd', 'e'], (c) => c.length > 1), [['a', 'b'], ['LONG'], ['c'], ['LONG2'], ['d', 'e']]);

  // Dates, in the account's time zone and clock.
  globalThis.document = { documentElement: { lang: 'en' } };
  const { formatDay, formatMoment, daysUntil, setFormatPrefs } = await import(join(tmp, 'format.mjs'));
  const at = Date.parse('2026-12-12T20:00:00Z');
  setFormatPrefs({ timeZone: 'Asia/Tokyo', clock: '24' });
  check('a moment in the zone and clock set', formatMoment('2026-12-12T20:00:00Z'), 'Dec 13, 2026, 05:00');
  check('today is the zone\'s', daysUntil('2026-12-12', at), -1);
  setFormatPrefs({ timeZone: 'America/New_York', clock: '24' });
  check('and another\'s', daysUntil('2026-12-12', at), 0);
  check('a day is that day in every zone', formatDay('2026-12-12', at), 'Dec 12');
  check('a time on the night the clocks change', formatDay('2027-03-28T02:30', at), 'Mar 28, 2027, 02:30');
  check('a time as stored, on a 24-hour clock', formatDay('2026-12-12T21:05', at), 'Dec 12, 21:05');
  setFormatPrefs({ timeZone: 'Not/AZone' });
  check('an unknown zone breaks nothing', formatMoment('2026-12-12T12:00:00Z') !== '', true);
  check('not a day', [formatDay('soon'), daysUntil('soon')], ['soon', null]);

  check('the palette', ['#787774', '#337ea9', '#D44C47', '#9f6b53'].map(optionHue), ['gray', 'blue', 'red', 'orange']);
  check('any other colour by its angle', ['#00c8ff', '#0f0', '#ff0000', '#7700ff', '#ff00aa'].map(optionHue), ['teal', 'green', 'red', 'purple', 'pink']);
  check('grey, none, nonsense', ['#808080', '', undefined, 'red;'].map(optionHue), ['gray', 'gray', 'gray', 'gray']);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
if (failed) process.exit(1);
console.log(`ok — table: ${passed} checks.`);
