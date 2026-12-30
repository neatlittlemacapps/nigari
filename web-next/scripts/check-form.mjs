// Asserts which properties a form asks for and what of its answers is stored
// (src/database/formAnswers.ts, spec 036 T046). The first list is held against
// the server's (formFillable, server/public_form.go): a type one of them takes
// and the other drops would lose an answer without a word.
//
//   node scripts/check-form.mjs

import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { build } = createRequire(createRequire(join(root, 'package.json')).resolve('vite'))('esbuild');
const tmp = mkdtempSync(join(tmpdir(), 'nigari-form-'));
let failed = 0;
let passed = 0;
const check = (name, got, want) => {
  const [g, w] = [JSON.stringify(got), JSON.stringify(want)];
  if (g === w) return void passed++;
  failed++;
  console.error(`FAIL ${name}\n  got  ${g}\n  want ${w}`);
};
/** The quoted words of a piece of source. */
const words = (source, from, to, quote) => {
  const start = source.indexOf(from);
  if (start < 0) throw new Error(`check-form: "${from}" not found`);
  return [...source.slice(start, source.indexOf(to, start)).matchAll(new RegExp(`${quote}(\\w+)${quote}`, 'g'))].map((m) => m[1]);
};

try {
  await build({ entryPoints: [join(root, 'src/database/formAnswers.ts')], bundle: true, format: 'esm', outfile: join(tmp, 'form.mjs'), logLevel: 'error' });
  const { answersOf, formFields, isFillable, isTitleTooLong } = await import(join(tmp, 'form.mjs'));

  const types = words(readFileSync(join(root, '../web/src/types.ts'), 'utf8'), 'export type PropType', ';', "'");
  const server = words(readFileSync(join(root, '../server/public_form.go'), 'utf8'), 'func formFillable', 'return true', '"');
  check('the types were found', types.length > server.length && server.length > 0, true);
  check('a form asks for what the server takes', types.filter((type) => isFillable({ type })).sort(), [...server].sort());

  const limit = Number(/maxTitleLen\s*=\s*(\d+)/.exec(readFileSync(join(root, '../server/ops.go'), 'utf8'))?.[1]);
  check('a title is as long as the server takes, counted as it counts', [isTitleTooLong('é'.repeat(limit)), isTitleTooLong('😀'.repeat(limit)), isTitleTooLong('a'.repeat(limit + 1))], [false, false, true]);

  const prop = (id, type) => ({ id, name: id, type });
  const schema = [prop('n', 'number'), prop('f', 'formula'), prop('t', 'text'), prop('m', 'multiselect'), prop('c', 'checkbox'), prop('w', 'files')];
  const ids = (fields) => fields.map((p) => p.id).join('');
  check('fields: the database’s order, without what is computed or hidden', [ids(formFields(schema)), ids(formFields(schema, ['t', 'w']))], ['ntmcw', 'nmc']);

  const fields = formFields(schema);
  check('nothing filled in: nothing stored', answersOf(fields, {}), {});
  check('a field left empty is left out', answersOf(fields, { n: '', t: '  ', m: [], w: [], c: undefined }), {});
  check('a number is stored as one, 0 too', answersOf(fields, { n: '2.5' }).n === 2.5 && answersOf(fields, { n: '0' }).n === 0, true);
  check('text keeps what was typed', answersOf(fields, { t: ' a ' }), { t: ' a ' });
  check('a box ticked and taken off again is an answer', answersOf(fields, { c: false }), { c: false });
  check('a property that has gone meanwhile', answersOf(fields, { gone: 'x', m: ['a'] }), { m: ['a'] });
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
if (failed) process.exit(1);
console.log(`ok — form: ${passed} checks.`);
