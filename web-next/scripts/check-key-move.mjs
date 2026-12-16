// Checks which keys the editor moves the selection for in code, and how
// (#1406): src/editor/keyMove.ts.
//
//   node scripts/check-key-move.mjs
//
// Quiet when wrong: a key taken here that Slate also handles moves twice, a
// key taken that should stay native (Up/Down, Home/End on a Mac) loses what
// the browser does for it, and a key missed is open to the race again.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = [];
const check = (name, got, want) => {
  const [g, w] = [JSON.stringify(got), JSON.stringify(want)];
  out.push({ name, got: g, want: w, ok: g === w });
};

const tmp = mkdtempSync(join(tmpdir(), 'nigari-key-move-'));
try {
  const bundle = join(tmp, 'keyMove.mjs');
  execFileSync(join(root, 'node_modules/esbuild/bin/esbuild'), [join(root, 'src/editor/keyMove.ts'), '--bundle', '--format=esm', '--outfile=' + bundle], {
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  const { keyMove } = await import(bundle);
  const k = (key, mods = '') => ({ key, shiftKey: mods.includes('s'), ctrlKey: mods.includes('c'), altKey: mods.includes('a'), metaKey: mods.includes('m') });

  // Windows and Linux.
  check('Shift+Left extends a character', keyMove(k('ArrowLeft', 's'), false), ['extend', 'left', 'character']);
  check('Shift+Right extends a character', keyMove(k('ArrowRight', 's'), false), ['extend', 'right', 'character']);
  check('Ctrl+Shift+Left extends a word', keyMove(k('ArrowLeft', 'cs'), false), ['extend', 'left', 'word']);
  check('Home moves to the line start', keyMove(k('Home'), false), ['move', 'backward', 'lineboundary']);
  check('Shift+End extends to the line end', keyMove(k('End', 's'), false), ['extend', 'forward', 'lineboundary']);
  check('Ctrl+Shift+Home extends to the start', keyMove(k('Home', 'cs'), false), ['extend', 'backward', 'documentboundary']);
  // Slate's own: plain and word moves without Shift.
  check('Left is Slate\'s', keyMove(k('ArrowLeft'), false), null);
  check('Ctrl+Right is Slate\'s', keyMove(k('ArrowRight', 'c'), false), null);
  // Native: Up, Down, Page Up/Down, other combinations.
  check('Up stays native', keyMove(k('ArrowUp'), false), null);
  check('Shift+Down stays native', keyMove(k('ArrowDown', 's'), false), null);
  check('Page Down stays native', keyMove(k('PageDown'), false), null);
  check('Alt+Shift+Left stays native off Apple', keyMove(k('ArrowLeft', 'as'), false), null);
  check('Ctrl+Alt+Shift+Left is not taken', keyMove(k('ArrowLeft', 'cas'), false), null);
  check('A letter is not taken', keyMove(k('a', 's'), false), null);

  // Apple.
  check('Cmd+Left moves to the line start', keyMove(k('ArrowLeft', 'm'), true), ['move', 'left', 'lineboundary']);
  check('Cmd+Shift+Right extends to the line end', keyMove(k('ArrowRight', 'ms'), true), ['extend', 'right', 'lineboundary']);
  check('Option+Shift+Left extends a word', keyMove(k('ArrowLeft', 'as'), true), ['extend', 'left', 'word']);
  check('Shift+Left extends a character on Apple', keyMove(k('ArrowLeft', 's'), true), ['extend', 'left', 'character']);
  check('Home stays native on Apple (it scrolls)', keyMove(k('Home'), true), null);
  check('Ctrl+Shift+Left is not a word on Apple', keyMove(k('ArrowLeft', 'cs'), true), null);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

const bad = out.filter((c) => !c.ok);
for (const c of bad) console.error(`check-key-move: ${c.name}: got ${c.got}, want ${c.want}`);
if (bad.length) process.exit(1);
console.log(`check-key-move: ${out.length} cases pass`);
