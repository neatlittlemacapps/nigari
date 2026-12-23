// Asserts how ui/Table moves and lays out (src/ui/tableGrid.ts, spec 035
// T007, T008) and which hue an option's stored colour gets
// (src/database/optionHue.ts).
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
  await build({ entryPoints: [join(root, 'src/ui/tableGrid.ts'), join(root, 'src/database/optionHue.ts')], bundle: true, format: 'esm', outdir: tmp, outbase: join(root, 'src'), outExtension: { '.js': '.mjs' }, logLevel: 'error' });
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

  check('blocks', blocks([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  check('pairs, a long one alone', pairs(['a', 'b', 'LONG', 'c', 'LONG2', 'd', 'e'], (c) => c.length > 1), [['a', 'b'], ['LONG'], ['c'], ['LONG2'], ['d', 'e']]);

  check('the palette', ['#787774', '#337ea9', '#D44C47', '#9f6b53'].map(optionHue), ['gray', 'blue', 'red', 'orange']);
  check('any other colour by its angle', ['#00c8ff', '#0f0', '#ff0000', '#7700ff', '#ff00aa'].map(optionHue), ['teal', 'green', 'red', 'purple', 'pink']);
  check('grey, none, nonsense', ['#808080', '', undefined, 'red;'].map(optionHue), ['gray', 'gray', 'gray', 'gray']);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
if (failed) process.exit(1);
console.log(`ok — table: ${passed} checks.`);
