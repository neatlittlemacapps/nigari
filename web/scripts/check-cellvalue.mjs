// Asserts what a stored property value means (src/cellValue.ts): both
// frontends draw from these answers (spec 035, R1).
//
//   node scripts/check-cellvalue.mjs
//
// The ones that would hurt most: a stored javascript: address drawn as a
// link, and a relation written as a bare id showing nothing.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'nigari-cellvalue-'));
const bundle = join(tmp, 'cellValue.mjs');
try {
  execFileSync(join(web, 'node_modules/esbuild/bin/esbuild'), [join(web, 'src/cellValue.ts'), '--bundle', '--format=esm', '--outfile=' + bundle], {
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  const { idList, checklistItems, checklistProgress, findPerson, linkTarget } = await import(bundle);
  let failed = 0;
  let passed = 0;
  const check = (name, got, want) => {
    const [g, w] = [JSON.stringify(got), JSON.stringify(want)];
    if (g === w) return void passed++;
    failed++;
    console.error(`FAIL ${name}\n  got  ${g}\n  want ${w}`);
  };

  check('a list stays', idList(['a', 'b']), ['a', 'b']);
  check('a bare id is a list of one', idList('a'), ['a']);
  check('nothing is no list', [idList(''), idList(null), idList(3)], [[], [], []]);

  check('plain strings are items', checklistItems(['Buy milk']), [{ id: 'i0', text: 'Buy milk', done: false }]);
  check('an item without an id gets one', checklistItems([{ text: 'x', done: true }]), [{ id: 'i0', text: 'x', done: true }]);
  check('an empty item is kept', checklistItems([{ id: 'n', text: '', done: false }]).length, 1);
  check('no list, no items', checklistItems('x'), []);
  check('progress leaves empty items out', checklistProgress(checklistItems([{ text: 'a', done: true }, { text: 'b' }, { text: ' ' }])), { done: 1, total: 2 });

  check('a web address shows its host', linkTarget('https://www.example.com/a?b=1'), { href: 'https://www.example.com/a?b=1', label: 'example.com' });
  check('a bare domain gets https', linkTarget('example.com/a').href, 'https://example.com/a');
  check('a port is not a scheme', linkTarget('intranet.local:8080/wiki').href, 'https://intranet.local:8080/wiki');
  check('javascript: is text', linkTarget('javascript:alert(1)'), { href: '', label: 'javascript:alert(1)' });
  check('mailto: is text', linkTarget('mailto:a@b.c').href, '');
  check('half an address is text', linkTarget('https://'), { href: '', label: 'https://' });

  const members = [{ userId: 'u1', name: 'u2' }, { userId: 'u2', name: 'Ada' }];
  check('a person by id before one by name', findPerson('u2', members)?.name, 'Ada');
  check('a person by name, any case', findPerson('ADA', members)?.userId, 'u2');
  check('someone without an account', findPerson('Bo', members) ?? null, null);

  if (failed) process.exit(1);
  console.log(`ok — stored values: ${passed} checks.`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
