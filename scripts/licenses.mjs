// Builds THIRD-PARTY-NOTICES.md — the one obligation almost every licence we
// depend on actually imposes: the notice has to travel with what you ship.
//
// nigari ships as ONE binary with the frontend embedded, so "what you ship"
// includes both sides. Both are read here: Go modules from `go list`, npm
// packages from node_modules.
//
// Generated, never hand-kept. A hand-written list is wrong the first time
// somebody adds a dependency, and nobody notices, because nothing fails.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const LICENCE_FILE = /^(LICEN[CS]E|COPYING)/i;

function licenceText(dir) {
  if (!dir || !existsSync(dir)) return '';
  const file = readdirSync(dir).find((f) => LICENCE_FILE.test(f));
  return file ? readFileSync(join(dir, file), 'utf8').trim() : '';
}

// ---- Go ----
// Only the modules compiled into a released binary. `go list -m all` is the
// whole module graph: goose alone added 74 modules there (drivers for
// ClickHouse, MySQL, Azure…) that nigari never compiles in, and 10,000 lines
// of notices for code that does not ship. `go list -deps` on the main package
// is what the linker sees, so tests and test-only modules drop out too.
//
// Which modules link differs by platform (go-isatty on darwin and windows,
// uuid not on windows), so the list is the union over every target the
// release workflow builds, read from the workflow rather than repeated here.
const release = readFileSync(join(repo, '.github/workflows/release.yml'), 'utf8');
const targets = [...release.matchAll(/^\s+build +([a-z0-9]+) +([a-z0-9]+)/gm)].map((m) => [m[1], m[2]]);
if (targets.length === 0) {
  console.error('licenses: no `build <os> <arch>` lines in .github/workflows/release.yml');
  process.exit(1);
}
const goByPath = new Map();
for (const [goos, goarch] of targets) {
  // -e: the embedded web/dist may not be built; the module list does not need it.
  const raw = execFileSync(
    'go',
    ['list', '-e', '-deps', '-f', '{{with .Module}}{{.Path}}\t{{.Version}}\t{{.Dir}}{{end}}', '.'],
    { cwd: repo, maxBuffer: 64 << 20, env: { ...process.env, GOOS: goos, GOARCH: goarch, CGO_ENABLED: '0' } },
  ).toString();
  for (const line of raw.split('\n')) {
    const [path, version, dir] = line.split('\t');
    if (!path || !version) continue; // the main module has no version
    goByPath.set(path, { name: path, version, licence: licenceText(dir) });
  }
}
const goMods = [...goByPath.values()].sort((a, b) => a.name.localeCompare(b.name));

// ---- npm ----
// Only what is actually shipped: dependencies, not devDependencies. Vite,
// TypeScript and Playwright build the thing and are not part of it.
//
// Both frontends are embedded (web/ and web-next/, spec 031), so both are
// read, each from its own node_modules; a package both ship at the same
// version is listed once. One devDependency of web-next/ ships all the same:
// Tailwind writes its base styles (preflight) into the CSS the build emits
// (spec 032).
const SHIPPED_DEV = { 'web-next': ['tailwindcss'] };
const seen = new Set();
const npmPkgs = [];
for (const folder of ['web', 'web-next']) {
  const pkg = JSON.parse(readFileSync(join(repo, folder, 'package.json'), 'utf8'));
  for (const name of [...Object.keys(pkg.dependencies ?? {}), ...(SHIPPED_DEV[folder] ?? [])]) {
    const dir = join(repo, folder, 'node_modules', name);
    let version = '';
    let id = '';
    try {
      const p = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
      version = p.version ?? '';
      id = typeof p.license === 'string' ? p.license : (p.license?.type ?? '');
    } catch {
      /* not installed — it shows up as a gap below rather than vanishing */
    }
    if (seen.has(`${name}@${version}`)) continue;
    seen.add(`${name}@${version}`);
    npmPkgs.push({ name, version, id, licence: licenceText(dir) });
  }
}

// ---- copied code ----
// Code copied into the source rather than installed: no package.json to read,
// so its notice is kept here. web-next/src/ui/ starts from shadcn's
// components (spec 032, research R7); the text is the LICENSE.md of the
// shadcn package at the version copied from.
const SHADCN_MIT = `MIT License

Copyright (c) 2023 shadcn

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;
npmPkgs.push({ name: 'shadcn (components copied into web-next/src/ui/)', version: '4.24.1', id: 'MIT', licence: SHADCN_MIT });

const all = [...npmPkgs, ...goMods];
const missing = all.filter((d) => !d.licence);

const out = [
  '# Third-party notices',
  '',
  'nigari ships as a single binary with its frontend embedded, so every',
  'component below travels inside it. Each is used under its own licence,',
  'reproduced here in full.',
  '',
  'nigari itself is AGPL-3.0 — see [LICENSE](LICENSE).',
  '',
  'Generated by `node scripts/licenses.mjs`. Do not edit by hand.',
  '',
  '## Summary',
  '',
  '| Component | Version | Licence |',
  '| --- | --- | --- |',
  ...npmPkgs.map((d) => `| ${d.name} | ${d.version} | ${d.id || '—'} |`),
  ...goMods.map((d) => `| ${d.name} | ${d.version} | — |`),
  '',
];
for (const d of all) {
  out.push(`## ${d.name} ${d.version}`.trimEnd(), '');
  if (d.licence) {
    out.push('```\n' + d.licence + '\n```');
  } else if (d.id) {
    // Some packages declare a licence and ship no text. Naming it is worth
    // more than a blank, and the reader can find the text by its SPDX id.
    out.push(`Declared as **${d.id}**. The package ships no licence text of its own;`);
    out.push(`the terms are those of the ${d.id} licence.`);
  } else {
    out.push('_This package declares no licence and ships no licence text._');
  }
  out.push('');
}
writeFileSync(join(repo, 'THIRD-PARTY-NOTICES.md'), out.join('\n'));

console.log(`  notices: ${npmPkgs.length} npm + ${goMods.length} Go → THIRD-PARTY-NOTICES.md`);
if (missing.length) console.log(`  without a licence file: ${missing.map((d) => d.name).join(', ')}`);
