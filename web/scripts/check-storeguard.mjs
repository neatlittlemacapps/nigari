// Asserts when the editor's autosave may store a document (src/storeGuard.ts,
// #1384).
//
//   node scripts/check-storeguard.mjs
//
// Same shape as check-flushtransport.mjs: the module is bundled with esbuild
// and asserted on. No framework.
//
// Why this exists: both ways it fails lose a page silently. Storing an empty
// copy the editor never filled wipes the page; refusing an empty page a person
// emptied leaves the old blocks in the store, where search, export and agents
// read them and a reload brings them back.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const web = join(here, '..');
const tmp = mkdtempSync(join(tmpdir(), 'nigari-storeguard-'));
const bundle = join(tmp, 'storeGuard.mjs');

try {
  try {
    execFileSync(
      join(web, 'node_modules/esbuild/bin/esbuild'),
      [join(web, 'src/storeGuard.ts'), '--bundle', '--format=esm', '--outfile=' + bundle],
      { stdio: ['ignore', 'ignore', 'pipe'] },
    );
  } catch (e) {
    console.error(String(e.stderr ?? e));
    process.exit(1);
  }

  const g = await import(bundle);
  const out = [];
  const check = (name, got, want) => out.push({ name, got: JSON.stringify(got), want: JSON.stringify(want) });
  const empty = [{ type: 'paragraph', content: [] }];
  const full = [{ type: 'paragraph', content: [{ type: 'text', text: 'hi' }] }];

  check('no blocks are empty', g.isEffectivelyEmpty([]), true);
  check('one empty paragraph is empty', g.isEffectivelyEmpty(empty), true);
  check('a paragraph with text is not', g.isEffectivelyEmpty(full), false);
  check('two empty paragraphs are not', g.isEffectivelyEmpty([...empty, ...empty]), false);
  check('an empty heading is not', g.isEffectivelyEmpty([{ type: 'heading', content: [] }]), false);

  check('an empty copy never shown is not stored over content', g.mayStore(empty, true, false), false);
  check('a page a person emptied is stored (#1384)', g.mayStore(empty, true, true), true);
  check('an empty new page is stored', g.mayStore(empty, false, false), true);
  check('content is stored', g.mayStore(full, true, false), true);

  let fail = 0;
  for (const c of out) {
    if (c.got !== c.want) {
      fail++;
      console.log(`  FAIL ${c.name}: got ${c.got}, want ${c.want}`);
    }
  }
  console.log(`\n  store guard: ${out.length - fail} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
