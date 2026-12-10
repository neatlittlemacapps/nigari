// Asserts how the editor's autosave sends a pending edit (src/flushTransport.ts,
// #1359).
//
//   node scripts/check-flushtransport.mjs
//
// Same shape as check-storagemove.mjs: the module is bundled with esbuild and
// asserted on. No framework.
//
// Why this exists: both ways it fails are silent. A keepalive body over 64 KiB
// is refused by the browser with nothing to show for it (a long page's last
// edit never stored), and a plain request where keepalive fitted is cancelled
// by a tab closing right after a move (a short page's last edit lost).

import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const web = join(here, '..');
const tmp = mkdtempSync(join(tmpdir(), 'nigari-flushtransport-'));
const bundle = join(tmp, 'flushTransport.mjs');

try {
  try {
    execFileSync(
      join(web, 'node_modules/esbuild/bin/esbuild'),
      [join(web, 'src/flushTransport.ts'), '--bundle', '--format=esm', '--outfile=' + bundle],
      { stdio: ['ignore', 'ignore', 'pipe'] },
    );
  } catch (e) {
    console.error(String(e.stderr ?? e));
    process.exit(1);
  }

  const ft = await import(bundle);
  const out = [];
  const check = (name, got, want) => out.push({ name, got: JSON.stringify(got), want: JSON.stringify(want) });
  const limit = ft.KEEPALIVE_LIMIT;

  check('the limit is 64 KiB', limit, 65536);
  check('a live save is a plain request', ft.keepaliveFor('live', 10), false);
  check('a short page leaving goes with keepalive', ft.keepaliveFor('leaving', 10), true);
  check('a page at the limit leaving goes with keepalive', ft.keepaliveFor('leaving', limit), true);
  check('a long page leaving is a plain request (#1359)', ft.keepaliveFor('leaving', limit + 1), false);
  check('a short page closing goes with keepalive', ft.keepaliveFor('closing', 10), true);
  check('a long page closing is a plain request', ft.keepaliveFor('closing', limit + 1), false);

  check('a failed save is told', ft.toastLeavingFailure(500, ''), true);
  check('a replaced document is not', ft.toastLeavingFailure(409, 'doc_replaced'), false);
  check('the other shape is not', ft.toastLeavingFailure(409, 'body_shape_mismatch'), false);
  check('an outside write on its way is not', ft.toastLeavingFailure(409, 'doc_catching_up'), false);
  check('a sign-out is not', ft.toastLeavingFailure(401, ''), false);
  check('a lost permission is not', ft.toastLeavingFailure(403, ''), false);
  check('no answer at all is not', ft.toastLeavingFailure(null, ''), false);

  let fail = 0;
  for (const c of out) {
    if (c.got !== c.want) {
      fail++;
      console.log(`  FAIL ${c.name}: got ${c.got}, want ${c.want}`);
    }
  }
  console.log(`\n  flush transport: ${out.length - fail} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
