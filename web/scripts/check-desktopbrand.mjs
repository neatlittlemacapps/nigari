// The desktop app's own screens wear the web app's colours (spec 029).
//
//   node scripts/check-desktopbrand.mjs
//
// The desktop app shows a page of its own before it knows any server: the
// connect screen (desktop/src/connect.html). It cannot load the web app's
// tokens.css, so it carries a copy of the few colours it uses, under the
// tokens' own names. The window behind it also has a colour before the page
// paints (desktop/src/main.js, windowBackground).
//
// A copy drifts. Before spec 029 the connect screen's button was the green of
// a legacy `--accent` while every button in the web app had moved to the
// raspberry `--color-primary`, so the first screen of the app did not match
// the sign-in screen it led to. When #1152 turns the primary colour purple, the
// same would happen again. This check fails until the copies follow:
//
//   1. Every token role the connect screen uses has, in light and dark, the
//      value web/src/tokens.css gives it.
//   2. The window background is the --color-surface-default value, light and
//      dark.
//
// A fix here changes the desktop app, which ships on its own: say in the plan
// that a new desktop release is needed (.specify/memory/surfaces.md, "Desktop
// app").
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => readFileSync(join(repo, p), 'utf8');

export const ROLES = [
  'color-surface-default',
  'color-surface-raised',
  'color-text-default',
  'color-text-muted',
  'color-border-default',
  'color-primary',
  'color-on-primary',
  'color-destructive',
];

// The body of the first block opened by `opener` (a string that ends in `{`),
// matched to its closing brace.
function block(text, opener) {
  const at = text.indexOf(opener);
  if (at < 0) return null;
  let depth = 0;
  for (let i = at + opener.length - 1; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}' && --depth === 0) return text.slice(at + opener.length, i);
  }
  return null;
}

// Custom properties declared directly in a block body (not in nested blocks).
function props(body) {
  const out = {};
  if (body == null) return out;
  let depth = 0;
  let flat = '';
  for (const ch of body) {
    if (ch === '{') depth++;
    if (depth === 0) flat += ch;
    if (ch === '}') depth--;
  }
  for (const m of flat.matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/g)) out[m[1]] = m[2].trim().toLowerCase().replace(/\s+/g, ' ');
  return out;
}

export function tokenThemes(tokensCss) {
  // Light: the top-level :root. Dark: the system-dark block, which is what a
  // page that follows prefers-color-scheme (as the connect screen does) gets.
  const darkMedia = block(tokensCss, '@media (prefers-color-scheme: dark) {');
  return {
    light: props(block(tokensCss, ':root {')),
    dark: props(block(darkMedia ?? '', ":root:not([data-theme='light']) {")),
  };
}

export function connectThemes(html) {
  // The first :root is light; the one inside the system-dark block is dark.
  const darkMedia = block(html, '@media (prefers-color-scheme: dark) {');
  return {
    light: props(block(html, ':root {')),
    dark: props(block(darkMedia ?? '', ':root {')),
  };
}

export function windowBackgrounds(mainJs) {
  const m = mainJs.match(/const windowBackground = \{\s*light:\s*'([^']+)',\s*dark:\s*'([^']+)'\s*\}/);
  return m ? { light: m[1].toLowerCase(), dark: m[2].toLowerCase() } : null;
}

export function compare({ tokensCss, connectHtml, mainJs }) {
  const failures = [];
  const tokens = tokenThemes(tokensCss);
  // tokens.css says dark twice: for a system in dark mode and for a workspace
  // set to dark ([data-theme='dark']). The copy follows the first; a change
  // made to one block only would leave the other theme, and this copy, behind.
  const explicitDark = props(block(tokensCss, "[data-theme='dark'] {"));
  for (const role of ROLES) {
    if (explicitDark[role] !== tokens.dark[role]) {
      failures.push(`tokens.css dark --${role} differs between the system-dark block (${tokens.dark[role]}) and [data-theme='dark'] (${explicitDark[role]})`);
    }
  }
  const connect = connectThemes(connectHtml);
  for (const theme of ['light', 'dark']) {
    for (const role of ROLES) {
      const want = tokens[theme][role];
      const got = connect[theme][role];
      if (!want) failures.push(`tokens.css has no ${theme} --${role}; update ROLES or the tokens`);
      else if (!got) failures.push(`connect.html has no ${theme} --${role} (tokens.css: ${want})`);
      else if (got !== want) failures.push(`connect.html ${theme} --${role} is ${got}, tokens.css says ${want}`);
    }
  }
  const bg = windowBackgrounds(mainJs);
  if (!bg) failures.push('main.js: no `const windowBackground = { light: …, dark: … }` found');
  else {
    for (const theme of ['light', 'dark']) {
      const want = tokens[theme]['color-surface-default'];
      if (bg[theme] !== want) failures.push(`main.js ${theme} window background is ${bg[theme]}, tokens.css --color-surface-default says ${want}`);
    }
  }
  return failures;
}

// ---- self-tests: each must fail on the drift it exists to catch ----------
function selfTest(real) {
  const problems = [];
  const expectFail = (name, input) => {
    if (compare(input).length === 0) problems.push(`self-test "${name}" passed but should fail`);
  };
  if (compare(real).length) return problems; // the real files are reported below
  expectFail('a changed token', {
    ...real,
    tokensCss: real.tokensCss.replace(/(--color-primary:\s*)#[0-9a-f]+/i, '$1#123456'),
  });
  expectFail('a changed connect colour', {
    ...real,
    connectHtml: real.connectHtml.replace(/(--color-primary:\s*)#[0-9a-f]+/i, '$1#123456'),
  });
  expectFail('a missing dark value', {
    ...real,
    connectHtml: real.connectHtml.replace(
      /(@media \(prefers-color-scheme: dark\) \{[\s\S]*?)--color-destructive:[^;]+;/,
      '$1',
    ),
  });
  expectFail('one dark block changed without the other', {
    ...real,
    tokensCss: real.tokensCss.replace(/(\[data-theme='dark'\] \{[\s\S]*?--color-primary:\s*)#[0-9a-f]+/i, '$1#123456'),
  });
  expectFail('a wrong window background', {
    ...real,
    mainJs: real.mainJs.replace(/(dark:\s*)'#[0-9a-f]+'/i, "$1'#191919'"),
  });
  return problems;
}

const real = {
  tokensCss: read('web/src/tokens.css'),
  connectHtml: read('desktop/src/connect.html'),
  mainJs: read('desktop/src/main.js'),
};
const failures = [...compare(real), ...selfTest(real)];
if (failures.length) {
  for (const f of failures) console.log(`  FAIL  ${f}`);
  console.log(`\n  FAILED — the desktop app's colours differ from web/src/tokens.css. Copy the token values into desktop/src (and plan a desktop release).`);
  process.exit(1);
}
console.log(`  desktop brand: ${ROLES.length} roles × light and dark match tokens.css, window background too; 5 self-tests fail as they should`);
