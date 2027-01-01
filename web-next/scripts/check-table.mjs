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
  await build({ entryPoints: [join(root, 'src/ui/tableGrid.ts'), join(root, 'src/ui/gradient.ts'),join(root, 'src/database/optionHue.ts'), join(root, 'src/format.ts')], bundle: true, format: 'esm', outdir: tmp, outbase: join(root, 'src'), outExtension: { '.js': '.mjs' }, logLevel: 'error' });
  const { step, blocks, pairs, besideIn } = await import(join(tmp, 'ui/tableGrid.mjs'));
  const { parseGradient } = await import(join(tmp, 'ui/gradient.mjs'));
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
  const cut = (rows, before, used) => blocks([...rows], 3, (r) => r, before, used);
  const say = (bs) => bs.map((b) => `${b.id}:${b.rows.join('')}`);
  const first = cut('abcdefg');
  check('blocks', say(first), ['0:abc', '1:def', '2:g']);
  check('the same rows again', say(cut('abcdefg', first)), say(first));
  check('a row added at the top moves no other', say(cut('Xabcdefg', first)), ['0:Xabc', '1:def', '2:g']);
  check('nor one in the middle, or at the end', say(cut('abcXdefgY', first)), ['0:abcX', '1:def', '2:gY']);
  check('a row taken out', say(cut('bcdefg', first)), ['0:bc', '1:def', '2:g']);
  check('many at once get blocks of their own', say(cut('abcPQRSTUdefg', first)), ['0:abc', '3:PQR', '4:STU', '1:def', '2:g']);
  check('one row moved to the top moves no other', say(cut('eabcdfg', first)), ['0:eabc', '1:df', '2:g']);
  check('of two that change places, neither changes block', say(cut('abcedfg', first)), ['0:abc', '1:edf', '2:g']);
  check('a kept row goes before the one in focus', cut('abABCDEcdefg', first, ['c', 'a']).find((b) => b.rows.includes('c')).id, 0);
  check('a hundred and fifty thousand rows at once', blocks(['a', ...Array.from({ length: 150000 }, (_, i) => `n${i}`), 'b'], 50, (r) => r, blocks(['a', 'b'], 50, (r) => r)).length, 3001);
  check('nor one moved down', say(cut('acdefbg', first)), ['0:ac', '1:defb', '2:g']);
  let grown = first;
  for (const r of 'ABCDEFGHIJKLMNOP') grown = cut(r + grown.flatMap((b) => b.rows).join(''), grown);
  check('added one at a time, no block passes twice the size', Math.max(...grown.map((b) => b.rows.length)), 6);
  const long = cut('abABCDEcdefg', first, ['c']);
  check('a block grown too long is cut, and the row in use stays in it', [say(long), long.find((b) => b.rows.includes('c')).id], [['3:abA', '4:BCD', '0:Ec', '1:def', '2:g'], 0]);
  // A thousand changes at random places: every row once and in order, no block
  // twice or too long, and the same rows again change nothing.
  let seed = 7;
  const any = (n) => (seed = (seed * 48271) % 2147483647) % n;
  let list = Array.from({ length: 40 }, (_, i) => `r${i}`);
  let now = blocks(list, 5, (r) => r);
  const wrong = [];
  for (let i = 0; i < 1000; i++) {
    const [row] = list.splice(any(list.length), any(3) ? 1 : 0);
    if (row === undefined || any(3)) list.splice(any(list.length + 1), 0, any(2) && row ? row : `n${i}`);
    list = list.length ? [...list] : ['r0'];
    now = blocks(list, 5, (r) => r, now);
    const again = blocks(list, 5, (r) => r, now);
    if (now.flatMap((b) => b.rows).join() !== list.join() || new Set(now.map((b) => b.id)).size !== now.length || now.some((b) => b.rows.length > 10 || !b.rows.length) || say(again).join() !== say(now).join()) wrong.push(i);
  }
  check('a thousand changes', wrong, []);
  check('every row once when the order is another', cut('gfedcba', first).flatMap((b) => b.rows).join(''), 'gfedcba');
  check('and no block twice', new Set(cut('gfedcba', first).map((b) => b.id)).size, cut('gfedcba', first).length);
  check('pairs, a long one alone', pairs(['a', 'b', 'LONG', 'c', 'LONG2', 'd', 'e'], (c) => c.length > 1), [['a', 'b'], ['LONG'], ['c'], ['LONG2'], ['d', 'e']]);

  // A gallery's keys: eight cards in lines of three, the last one of two.
  const goes = (at, key, mod = false) => besideIn(at, 3, 8, key, mod);
  check('a card on, and back over the end of a line', [goes(2, 'ArrowRight'), goes(3, 'ArrowLeft')], [3, 2]);
  check('a line down and up', [goes(1, 'ArrowDown'), goes(4, 'ArrowUp')], [4, 1]);
  check('down to a line that is not full', goes(5, 'ArrowDown'), 7);
  check('the edges stay', [goes(0, 'ArrowLeft'), goes(1, 'ArrowUp'), goes(7, 'ArrowRight'), goes(6, 'ArrowDown')], [0, 1, 7, 6]);
  check('a line\'s ends, and the gallery\'s', [goes(4, 'Home'), goes(4, 'End'), goes(6, 'End'), goes(4, 'Home', true), goes(4, 'End', true)], [3, 5, 7, 0, 7]);
  check('any other key', [goes(4, 'a'), goes(4, 'ArrowDown', true)], [null, null]);

  // A cover's gradient, as CSS lays it over a box of 16 by 9.
  check('to the right', parseGradient('linear-gradient(90deg, #111, #222)', 16, 9), { x1: 0, y1: 4.5, x2: 16, y2: 4.5, stops: [{ offset: 0, color: '#111' }, { offset: 1, color: '#222' }] });
  check('down, when it says nothing', parseGradient('linear-gradient(#111,#222)', 16, 9), parseGradient('linear-gradient(to bottom, #111, #222)', 16, 9));
  check('corner to corner', (({ x1, y1, x2, y2 }) => [x1, y1, x2, y2])(parseGradient('linear-gradient(135deg,#111,#222)', 10, 10)), [0, 0, 10, 10]);
  check('three tones, one without its place', parseGradient('linear-gradient(120deg, #111 10%, rgba(1, 2, 3, 0.5), #333 90%)', 16, 9).stops, [{ offset: 0.1, color: '#111' }, { offset: 0.5, color: 'rgba(1, 2, 3, 0.5)' }, { offset: 0.9, color: '#333' }]);
  check('an angle in another unit', parseGradient('linear-gradient(0.25turn, #111, #222)', 16, 9), parseGradient('linear-gradient(90deg, #111, #222)', 16, 9));
  // An agent can store any gradient; without this a cover read as none (code review).
  const down = parseGradient('linear-gradient(#111, rgb(1, 2, 3))', 16, 9);
  check('the colours of one it cannot draw', ['radial-gradient(circle at top, #111, rgb(1, 2, 3))', 'linear-gradient(to nowhere, #111, rgb(1, 2, 3))', 'linear-gradient(90deg, #111 4px, rgb(1, 2, 3) 50% 60%)'].map((css) => parseGradient(css, 16, 9)), [down, down, down]);
  check('what has no two colours', ['linear-gradient(#111)', 'linear-gradient(var(--x), #222)', '#111 #222', ''].map((css) => parseGradient(css, 16, 9)), [null, null, null, null]);

  // Dates, in the account's time zone and clock.
  globalThis.document = { documentElement: { lang: 'en' } };
  const { formatDay, formatDayAndTime, formatMoment, daysUntil, setFormatPrefs } = await import(join(tmp, 'format.mjs'));
  const at = Date.parse('2026-12-12T20:00:00Z');
  setFormatPrefs({ timeZone: 'Asia/Tokyo', clock: '24' });
  check('a moment in the zone and clock set', formatMoment('2026-12-12T20:00:00Z'), 'Dec 13, 2026, 05:00');
  check('today is the zone\'s', daysUntil('2026-12-12', at), -1);
  // A page's versions by day (spec 037): `at` is 05:00 on the 13th in Tokyo.
  check('hours ago, over midnight', formatDayAndTime('2026-12-12T14:59:00Z', at), { day: 'Yesterday', time: '23:59' });
  check('the same day there', formatDayAndTime('2026-12-12T15:10:00Z', at), { day: 'Today', time: '00:10' });
  check('before that, its date', formatDayAndTime('2026-12-10T20:00:00Z', at).day, 'December 11');
  check('another year, with the year', formatDayAndTime('2025-12-31T10:00:00Z', at).day, 'December 31, 2025');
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
