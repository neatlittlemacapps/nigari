// Asserts which tags are suggested, and in what order (src/tagSuggest.ts, #1689).
//
//   node scripts/check-tagsuggest.mjs
//
// Same shape as check-columnenter.mjs: esbuild bundles the module once and it
// is imported. No framework. Enter takes the first suggestion, in both
// frontends, so what comes first is what lands on the page.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const web = join(here, '..');
const tmp = mkdtempSync(join(tmpdir(), 'nigari-tagsuggest-'));
const bundle = join(tmp, 'tagSuggest.mjs');

try {
  try {
    execFileSync(
      join(web, 'node_modules/esbuild/bin/esbuild'),
      [join(web, 'src/tagSuggest.ts'), '--bundle', '--format=esm', '--outfile=' + bundle],
      { stdio: ['ignore', 'ignore', 'pipe'] },
    );
  } catch (e) {
    console.error(String(e.stderr ?? e));
    process.exit(1);
  }

  const { suggestTags } = await import(bundle);
  const all = ['project-a', 'project', 'big-idea', 'my-project', 'launch'].map((tag, i) => ({ tag, count: 9 - i }));
  const out = [];
  const check = (name, draft, already, want) => out.push({ name, got: suggestTags(all, draft, already).map((s) => s.tag + (s.similar ? '?' : '')).join(' '), want });

  // ---- a tag typed in full is that tag (#1689) ----
  check('typed in full: it comes before a longer one in more use', 'project', [], 'project project-a my-project');
  check('in capitals and with a #', '#PROJECT', [], 'project project-a my-project');
  check('with a space where the tag has a dash', 'Big idea', [], 'big-idea');
  check('already on the page: nothing longer in its place', 'project', ['Project'], '');

  // ---- the rest as it was ----
  check('nothing typed: the most used first', '', [], 'project-a project big-idea my-project launch');
  check('what is on the page is not offered', 'proj', ['project'], 'project-a my-project');
  check('starting with it, before containing it', 'proj', [], 'project-a project my-project');
  check('a typo finds the tag, marked as similar', 'lanch', [], 'launch?');

  const bad = out.filter((c) => c.got !== c.want);
  for (const c of bad) console.error(`  ✗ ${c.name}: got "${c.got}", want "${c.want}"`);
  if (bad.length) process.exitCode = 1;
  else console.log(`  tag suggestions: ${out.length} cases checked`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
