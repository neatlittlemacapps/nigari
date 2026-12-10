// Holds web-next/ to its design system (spec 032, research R4).
//
//   node scripts/check-ui.mjs               # check src/ (and catalog/)
//   node scripts/check-ui.mjs --self-test   # prove every rule refuses what it should
//
// The new frontend styles with Tailwind utility classes, and its rules are the
// owner's: a component owns its look (no className or style from where it is
// used, 2026-12-04), and every value is a token (spec 001, kept for web-next).
// web/'s check-tokens.mjs cannot see either: it reads CSS declarations and
// raw literals, and `bg-[#fff]` or `text-red-500` is neither.
//
// So this script asks Tailwind itself. It loads Tailwind's design system from
// src/styles.css (Tailwind with the token theme, theme.css) and hands it every
// class the code uses. A class is refused when
//   - Tailwind makes nothing of it: a typo, its own palette (`text-red-500`)
//     or a default scale step (`p-4`), all gone with `--*: initial`;
//   - it carries an arbitrary value, property or variant (`[…]`);
//   - it names a custom property (`z-(--x)`) that tokens.css does not write,
//     or a palette step (components use roles, spec 019);
//   - the CSS it produces holds a number, length or colour outside a var():
//     Tailwind accepts bare numbers for some utilities whatever the theme says
//     (`opacity-50`, `outline-offset-2`, `ring-2`), so the output is judged,
//     not only the name. 0 and 100% pass: they are not a look;
//   - it uses `dark:`. tokens.css already gives every role its dark value; a
//     class with its own would be a second one.
// And from the syntax tree, outside src/ui/: className or style on a
// component (a capitalised tag), a raw <button>, <input>, <select> or
// <textarea>, and role="dialog" (use the component). style is refused
// everywhere, ui/ included, because a style is a literal, with one exception
// the owner allowed (2026-12-09, docs/decisions.md): src/ui/ColumnRow.tsx may
// set `gridTemplateColumns`, and nothing else, as an object literal. A
// column layout's widths (70/30) are stored data, not a look, and no token
// or class can hold every split a person can drag to.
// And src/ui/KeyboardBar.tsx may set `bottom` (owner, 2026-12-10, #1357):
// the on-screen keyboard's height, measured from the device, which no token
// can hold either.
//
// And every component in src/ui/ is shown and described: the catalogue
// (catalog/main.tsx) imports it, so its states are drawn, photographed and
// run through axe (web/tests/catalog.mjs), and src/ui/README.md has an entry
// (`## Name`) saying what it is for. A component without them is one nobody
// checked in dark or read the rules of.
//
// Classes are read where they are written: className attributes (every string
// inside the expression), and cva() calls: its base classes, the values of its
// `variants`, and the `class` of each compound variant (the other keys there,
// `emphasis: 'high'`, are variant names, not classes). A class built at run
// time from anything else is not seen; build it with cva.
//
// Tailwind's design system is loaded through __unstable__loadDesignSystem,
// an export Tailwind may change: tailwindcss is pinned to an exact version in
// package.json, and the self-test fails if an upgrade breaks it.

import { readFileSync, readdirSync, statSync, existsSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(join(root, 'package.json'));
const ts = require('typescript');
const tailwind = await import(require.resolve('tailwindcss'));
const loadDesignSystem = tailwind.__unstable__loadDesignSystem ?? tailwind.default?.__unstable__loadDesignSystem;

const tokensCss = join(root, '../web/src/tokens.css');
const entry = join(root, 'src/styles.css');
// Generated from the tokens and checked by web/scripts/check-build-tokens.mjs.
const GENERATED = new Set(['src/theme.css']);
const RAW = new Set(['button', 'input', 'select', 'textarea']);
// Values that are not a look: nothing, everything.
const ALLOWED_LITERALS = new Set(['0', '100%']);

// ---- what Tailwind and the tokens know ---------------------------------------

async function designSystem() {
  if (typeof loadDesignSystem !== 'function') {
    throw new Error('tailwindcss no longer exports __unstable__loadDesignSystem: this check needs updating with the upgrade');
  }
  const loadStylesheet = async (id, base) => {
    const path = id === 'tailwindcss' ? require.resolve('tailwindcss/index.css') : resolve(base, id);
    return { path, base: dirname(path), content: readFileSync(path, 'utf8') };
  };
  return loadDesignSystem(readFileSync(entry, 'utf8'), { base: dirname(entry), loadStylesheet });
}

const tokens = new Set([...readFileSync(tokensCss, 'utf8').matchAll(/^\s*(--[\w-]+)\s*:/gm)].map((m) => m[1]));

// ---- reading the code ----------------------------------------------------------

function files(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...files(p));
    else if (/\.(tsx?|css)$/.test(name) && !name.endsWith('.d.ts')) out.push(p);
  }
  return out;
}

// Every string literal inside a node, with its line.
// An object literal is skipped: in `className={look({ emphasis: 'high' })}`
// its strings are cva's variant names, read where cva() is called.
function strings(node, sf, out = []) {
  if (ts.isObjectLiteralExpression(node)) return out;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) out.push({ text: node.text, line: line(sf, node) });
  else if (ts.isTemplateExpression(node)) {
    out.push({ text: node.head.text, line: line(sf, node) });
    for (const span of node.templateSpans) {
      strings(span.expression, sf, out);
      out.push({ text: span.literal.text, line: line(sf, span) });
    }
  } else {
    // forEachChild stops at the first callback that returns something truthy,
    // and `strings` returns its array: without the braces only the first
    // string of `[...].join(' ')` was ever read (found by the self-test).
    ts.forEachChild(node, (child) => {
      strings(child, sf, out);
    });
  }
  return out;
}

const line = (sf, node) => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
const propName = (p) => (p.name && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) ? p.name.text : '');

// The classes inside a cva() call: base, variant values, compound `class`.
function cvaStrings(call, sf) {
  const [base, config] = call.arguments;
  const out = base ? strings(base, sf) : [];
  if (config && ts.isObjectLiteralExpression(config)) {
    for (const p of config.properties) {
      if (!ts.isPropertyAssignment(p)) continue;
      const name = propName(p);
      if (name === 'variants' && ts.isObjectLiteralExpression(p.initializer)) {
        for (const variant of p.initializer.properties) {
          if (!ts.isPropertyAssignment(variant) || !ts.isObjectLiteralExpression(variant.initializer)) continue;
          for (const value of variant.initializer.properties) if (ts.isPropertyAssignment(value)) strings(value.initializer, sf, out);
        }
      } else if (name === 'compoundVariants' && ts.isArrayLiteralExpression(p.initializer)) {
        for (const compound of p.initializer.elements) {
          if (!ts.isObjectLiteralExpression(compound)) continue;
          for (const q of compound.properties) {
            if (ts.isPropertyAssignment(q) && (propName(q) === 'class' || propName(q) === 'className')) strings(q.initializer, sf, out);
          }
        }
      }
    }
  }
  return out;
}

// The class lists a cva() call can produce: one per combination of its
// variants, each with its base, the value of every variant and the compound
// variants whose conditions hold. Read so that two classes setting the same
// property in one combination are seen (conflicts(), below).
function cvaGroups(call, sf) {
  const [base, config] = call.arguments;
  const baseStrings = base ? strings(base, sf) : [];
  const variants = []; // [name, [[value, strings]]]
  const compounds = []; // [{ name: [values] }, strings]
  const literals = (node) =>
    ts.isStringLiteralLike(node) ? [node.text] : ts.isArrayLiteralExpression(node) ? node.elements.filter(ts.isStringLiteralLike).map((e) => e.text) : [];
  if (config && ts.isObjectLiteralExpression(config)) {
    for (const p of config.properties) {
      if (!ts.isPropertyAssignment(p)) continue;
      if (propName(p) === 'variants' && ts.isObjectLiteralExpression(p.initializer)) {
        for (const v of p.initializer.properties) {
          if (!ts.isPropertyAssignment(v) || !ts.isObjectLiteralExpression(v.initializer)) continue;
          variants.push([propName(v), v.initializer.properties.filter(ts.isPropertyAssignment).map((value) => [propName(value), strings(value.initializer, sf)])]);
        }
      } else if (propName(p) === 'compoundVariants' && ts.isArrayLiteralExpression(p.initializer)) {
        for (const c of p.initializer.elements) {
          if (!ts.isObjectLiteralExpression(c)) continue;
          const when = {};
          let cls = [];
          for (const q of c.properties) {
            if (!ts.isPropertyAssignment(q)) continue;
            const n = propName(q);
            if (n === 'class' || n === 'className') cls = strings(q.initializer, sf);
            else when[n] = literals(q.initializer);
          }
          compounds.push([when, cls]);
        }
      }
    }
  }
  let combos = [{ picked: {}, strings: [...baseStrings] }];
  for (const [name, values] of variants) {
    combos = combos.flatMap((c) => values.map(([value, ss]) => ({ picked: { ...c.picked, [name]: value }, strings: [...c.strings, ...ss] })));
  }
  return combos.map((c) => {
    const extra = compounds.filter(([when]) => Object.entries(when).every(([n, vs]) => vs.includes(c.picked[n]))).flatMap(([, ss]) => ss);
    return { label: Object.entries(c.picked).map(([n, v]) => `${n}=${v}`).join(' '), strings: [...c.strings, ...extra] };
  });
}

// The styles allowed (see the head of this file): each file, and the one
// property it may set.
const STYLE_EXCEPTIONS = [
  { file: 'src/ui/ColumnRow.tsx', property: 'gridTemplateColumns' },
  { file: 'src/ui/KeyboardBar.tsx', property: 'bottom' },
];

/** Whether a style attribute is `{{ <property>: … }}` and nothing else: no
 *  spread, no second property, no object built elsewhere. */
function onlyProperty(attr, property, sf) {
  const expr = attr.initializer && ts.isJsxExpression(attr.initializer) ? attr.initializer.expression : null;
  if (!expr || !ts.isObjectLiteralExpression(expr) || expr.properties.length !== 1) return false;
  const [p] = expr.properties;
  return (ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p)) && p.name.getText(sf) === property;
}

function readTsx(file, rel, inUi, classes, findings, groups = []) {
  const text = readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const refuse = (node, why) => findings.push(`${rel}:${line(sf, node)}: ${why}`);
  const visit = (node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(sf);
      const component = /^[A-Z]/.test(tag) || tag.includes('.');
      if (!inUi && RAW.has(tag)) refuse(node, `a raw <${tag}>: use the component from src/ui/`);
      for (const attr of node.attributes.properties) {
        if (!ts.isJsxAttribute(attr)) continue;
        const name = attr.name.getText(sf);
        if (name === 'style' && !STYLE_EXCEPTIONS.some((x) => rel.endsWith(x.file) && onlyProperty(attr, x.property, sf))) {
          refuse(attr, `style on <${tag}>: a style is a literal; the look comes from token classes`);
        }
        else if (name === 'className' && component && !inUi) refuse(attr, `className on <${tag}>: a component owns its look; a variation is a prop`);
        else if (name === 'className' && attr.initializer) {
          const ss = strings(attr.initializer, sf);
          for (const s of ss) classes.push({ ...s, rel });
          groups.push({ rel, label: 'className', strings: ss });
        } else if (name === 'role' && !inUi && attr.initializer && strings(attr.initializer, sf).some((s) => s.text === 'dialog')) {
          refuse(attr, 'a hand-made dialog (role="dialog"): use the component');
        }
      }
    }
    if (ts.isCallExpression(node) && node.expression.getText(sf) === 'cva') {
      for (const s of cvaStrings(node, sf)) classes.push({ ...s, rel });
      for (const g of cvaGroups(node, sf)) groups.push({ rel, ...g });
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
}

// A stylesheet may @apply token classes and set keyword values; a literal in a
// declaration is refused like one in a class's output.
function readCss(file, rel, classes, findings) {
  const text = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  const lineAt = (i) => text.slice(0, i).split('\n').length;
  for (const m of text.matchAll(/@apply\s+([^;]+);/g)) classes.push({ text: m[1], line: lineAt(m.index), rel });
  for (const m of text.matchAll(/(?:^|[{;\s])([a-z-]+)\s*:\s*([^;{}]+);/g)) {
    const literal = literalIn(m[2]);
    if (literal) findings.push(`${rel}:${lineAt(m.index)}: ${m[1]}: ${m[2].trim()} holds ${literal}, not a token`);
  }
}

// ---- judging a class ------------------------------------------------------------

// The first literal in a CSS value once every var() is taken out, or null.
function literalIn(value) {
  let v = value;
  for (let prev; prev !== v; ) {
    prev = v;
    v = v.replace(/var\([^()]*\)/g, ' ');
  }
  const hit = v.match(/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|color-mix|color)\(|(?<![\w-])-?\d*\.?\d+(?:[a-z]+|%)?(?![\w-])/g);
  return hit?.find((h) => !ALLOWED_LITERALS.has(h)) ?? null;
}

// The declarations of a rule as Tailwind prints it, without the @property
// blocks it adds (their initial values are Tailwind's, not the class's).
function declarations(css) {
  const body = css.replace(/@property[^{]*\{[^{}]*\}/g, '');
  const out = [];
  for (const block of body.matchAll(/\{([^{}]*)\}/g)) {
    for (const d of block[1].split(';')) {
      const i = d.indexOf(':');
      if (i > 0) out.push([d.slice(0, i).trim(), d.slice(i + 1).trim()]);
    }
  }
  return out;
}

function judge(ds, candidates) {
  const css = ds.candidatesToCss(candidates);
  return candidates.map((c, i) => {
    if (c.includes('[')) return 'an arbitrary value, property or variant ([…]): name a token';
    const variants = c.split(':').slice(0, -1);
    if (variants.includes('dark')) return 'dark: gives a second dark value; tokens.css already switches every role';
    for (const [, name] of c.matchAll(/\((?:[\w-]+:)?(--[\w-]+)\)/g)) {
      if (name.startsWith('--palette-')) return `${name} is a palette step: use a colour role (spec 019)`;
      if (!tokens.has(name)) return `${name} is not a token (web/src/tokens.css)`;
    }
    if (!css[i]) return 'Tailwind makes nothing of it: not a token name, or a scale or palette the theme dropped';
    for (const [prop, value] of declarations(css[i])) {
      const literal = literalIn(value);
      if (literal) return `its CSS sets ${prop}: ${value}, a literal (${literal}), not a token`;
    }
    return null;
  });
}

async function scan(dirs, base) {
  const findings = [];
  const classes = [];
  const groups = [];
  for (const dir of dirs) {
    for (const file of files(dir)) {
      const rel = relative(base, file).split(sep).join('/');
      if (GENERATED.has(rel)) continue;
      if (file.endsWith('.css')) readCss(file, rel, classes, findings);
      else readTsx(file, rel, /(^|\/)src\/ui\//.test(rel), classes, findings, groups);
    }
  }
  const ds = await designSystem();
  const unique = [...new Set(classes.flatMap((c) => c.text.split(/\s+/).filter(Boolean)))];
  const verdicts = new Map(judge(ds, unique).map((v, i) => [unique[i], v]));
  for (const { text, line: at, rel } of classes) {
    for (const c of text.split(/\s+/).filter(Boolean)) {
      const why = verdicts.get(c);
      if (why) findings.push(`${rel}:${at}: \`${c}\`: ${why}`);
    }
  }
  findings.push(...conflicts(ds, groups));
  return { findings: [...new Set(findings)], classes: unique.length };
}

// Two classes in one list that set the same property under the same variants.
// Without tailwind-merge both reach the stylesheet, and the one Tailwind
// happens to print later wins, whatever the code meant: a base bg-transparent
// beat every tone's fill in Button (the ux-ui-audit, spec 032). A declaration
// that reads a --tw-* variable is left out: it defers to the class that sets
// the variable (transition-colors and duration-*), which is how Tailwind
// composes utilities on purpose. Alternatives (a ternary in a className) count
// as one list: write them with cva.
function conflicts(ds, groups) {
  const out = [];
  const cache = new Map();
  const props = (c) => {
    if (!cache.has(c)) {
      const css = ds.candidatesToCss([c])[0] ?? '';
      const variant = c.replace(/\([^()]*\)/g, '').split(':').slice(0, -1).join(':');
      cache.set(c, declarations(css).filter(([, v]) => !/var\(--tw-/.test(v)).map(([p]) => `${variant}|${p}`));
    }
    return cache.get(c);
  };
  for (const { rel, label, strings: ss } of groups) {
    const owner = new Map();
    for (const { text, line: at } of ss) {
      for (const c of text.split(/\s+/).filter(Boolean)) {
        for (const key of props(c)) {
          const other = owner.get(key);
          if (other && other.c !== c) {
            const [variant, prop] = key.split('|');
            out.push(`${rel}:${at}: \`${other.c}\` and \`${c}\` both set ${variant ? variant + ': ' : ''}${prop} (${label}): the later in Tailwind's order wins, not the variant; set it once`);
          } else owner.set(key, { c });
        }
      }
    }
  }
  return out;
}

// Each src/ui/<Name>.tsx needs an import in catalog/main.tsx and a `## Name`
// heading in src/ui/README.md.
function coverage(base) {
  const ui = join(base, 'src/ui');
  if (!existsSync(ui)) return [];
  const read = (p) => (existsSync(join(base, p)) ? readFileSync(join(base, p), 'utf8') : '');
  const catalog = read('catalog/main.tsx');
  const readme = read('src/ui/README.md');
  const findings = [];
  for (const file of readdirSync(ui).filter((f) => f.endsWith('.tsx')).sort()) {
    const name = file.slice(0, -4);
    if (!new RegExp(`from (['"])\\.\\./src/ui/${name}\\1`).test(catalog)) {
      findings.push(`src/ui/${file}: not in the catalogue: import it in catalog/main.tsx and show every state in a [data-section]`);
    }
    if (!new RegExp(`^## ${name}$`, 'm').test(readme)) findings.push(`src/ui/${file}: no entry in src/ui/README.md (a \`## ${name}\` heading)`);
  }
  return findings;
}

// ---- self-test ------------------------------------------------------------------

// Each case is a file put into a scratch src/ (or src/ui/) and what the check
// must say about it. Those expecting null must pass: the rules are not so
// strict that a component written the right way fails them.
const CASES = [
  ['src/Screen.tsx', 'export const S = () => <Button className="bg-primary" />;', /className on <Button>/],
  ['src/Screen.tsx', 'export const S = () => <div style={{ color: "red" }} />;', /style on <div>/],
  ['src/ui/Thing.tsx', 'export const T = () => <span style={{}} />;', /style on <span>/],
  // The one exception (ColumnRow's widths) is that file and that property only.
  ['src/ui/ColumnRow.tsx', 'export const C = () => <div style={{ color: "red" }} />;', /style on <div>/],
  ['src/ui/ColumnRow.tsx', 'const w = "1fr";\nexport const C = () => <div style={{ gridTemplateColumns: w, color: "red" }} />;', /style on <div>/],
  ['src/ui/ColumnRow.tsx', 'const s = { color: "red" };\nexport const C = () => <div style={{ ...s }} />;', /style on <div>/],
  ['src/ui/Thing.tsx', 'const w = "1fr";\nexport const T = () => <div style={{ gridTemplateColumns: w }} />;', /style on <div>/],
  // KeyboardBar's: `bottom` only, in that file only, and not ColumnRow's.
  ['src/ui/KeyboardBar.tsx', 'const b = 0;\nexport const K = () => <div style={{ top: b }} />;', /style on <div>/],
  ['src/ui/KeyboardBar.tsx', 'const b = 0;\nexport const K = () => <div style={{ bottom: b, left: b }} />;', /style on <div>/],
  ['src/ui/Thing.tsx', 'const b = 0;\nexport const T = () => <div style={{ bottom: b }} />;', /style on <div>/],
  ['src/ui/ColumnRow.tsx', 'const b = 0;\nexport const C = () => <div style={{ bottom: b }} />;', /style on <div>/],
  ['src/Screen.tsx', 'export const S = () => <button type="button" />;', /a raw <button>/],
  ['src/Screen.tsx', 'export const S = () => <input />;', /a raw <input>/],
  ['src/Screen.tsx', 'export const S = () => <select />;', /a raw <select>/],
  ['src/Screen.tsx', 'export const S = () => <textarea />;', /a raw <textarea>/],
  ['src/Screen.tsx', 'export const S = () => <div role="dialog" />;', /hand-made dialog/],
  ['src/Screen.tsx', 'export const S = () => <div className="bg-[#fff]" />;', /`bg-\[#fff\]`: an arbitrary value/],
  ['src/Screen.tsx', 'export const S = () => <div className="data-[open]:bg-primary" />;', /an arbitrary value, property or variant/],
  ['src/Screen.tsx', 'export const S = () => <div className="text-red-500" />;', /`text-red-500`: Tailwind makes nothing of it/],
  ['src/Screen.tsx', 'export const S = () => <div className="p-4" />;', /`p-4`: Tailwind makes nothing of it/],
  ['src/Screen.tsx', 'export const S = () => <div className="opacity-50" />;', /`opacity-50`: its CSS sets opacity: 50%/],
  ['src/Screen.tsx', 'export const S = () => <div className="outline-offset-2" />;', /`outline-offset-2`: its CSS sets outline-offset: 2px/],
  ['src/Screen.tsx', 'export const S = () => <div className="dark:bg-primary" />;', /`dark:bg-primary`: dark: gives a second/],
  ['src/Screen.tsx', 'export const S = () => <div className="bg-(--palette-red-500)" />;', /--palette-red-500 is a palette step/],
  ['src/Screen.tsx', 'export const S = () => <div className="z-(--nowhere)" />;', /--nowhere is not a token/],
  ['src/Screen.tsx', 'const x = 1;\nexport const S = () => <div className={`flex ${x ? "text-red-500" : ""}`} />;', /`text-red-500`/],
  ['src/ui/Thing.tsx', "export const T = () => <span className={['flex', 'text-red-500'].join(' ')} />;", /`text-red-500`/],
  ['src/ui/Thing.tsx', "import { cva } from 'class-variance-authority';\nexport const look = cva('bg-[red]');", /`bg-\[red\]`: an arbitrary value/],
  ['src/ui/Thing.tsx', "import { cva } from 'class-variance-authority';\nexport const look = cva('', { variants: { size: { md: 'h-7' } } });", /`h-7`: Tailwind makes nothing of it/],
  ['src/ui/Thing.tsx', "import { cva } from 'class-variance-authority';\nexport const look = cva('', { variants: { tone: { a: '' } }, compoundVariants: [{ tone: 'a', class: 'text-red-500' }] });", /`text-red-500`/],
  ['src/ui/Thing.tsx', 'export const T = () => <span className="bg-primary bg-transparent" />;', /`bg-primary` and `bg-transparent` both set background-color/],
  ['src/ui/Thing.tsx', "import { cva } from 'class-variance-authority';\nexport const look = cva('text-text-default', { variants: { tone: { a: 'text-primary', b: '' } } });", /both set color \(tone=a\)/],
  ['src/ui/Thing.tsx', "import { cva } from 'class-variance-authority';\nexport const look = cva('', { variants: { e: { h: '' }, t: { p: '' } }, compoundVariants: [{ e: ['h'], t: 'p', class: 'bg-primary' }, { e: 'h', class: 'bg-transparent' }] });", /both set background-color \(e=h t=p\)/],
  ['src/extra.css', '.x {\n  @apply text-red-500;\n}', /`text-red-500`: Tailwind makes nothing of it/],
  ['src/extra.css', '.x {\n  color: #fff;\n}', /color: #fff holds #fff, not a token/],
  [
    'src/ui/Ok.tsx',
    [
      "import { cva } from 'class-variance-authority';",
      "const look = cva(['inline-flex items-center rounded-button transition-colors duration-(--motion-duration-base) bg-transparent hover:bg-hover', 'focus-visible:outline-(length:--focus-width) data-disabled:opacity-(--button-disabled-opacity)'], {",
      "  variants: { emphasis: { high: 'text-on-primary', low: '' }, size: { md: 'h-control-height px-button-padding-x-md text-button-md' } },",
      "  compoundVariants: [{ emphasis: 'high', size: 'md', class: 'hover:not-data-disabled:bg-primary-hover' }],",
      '});',
      "export const Ok = () => <button type=\"button\" className={look({ emphasis: 'high', size: 'md' })} />;",
      'export const Screen = () => <div className="flex flex-col gap-150 text-sm text-text-muted"><Ok /></div>;',
    ].join('\n'),
    null,
  ],
  ['src/ui/ColumnRow.tsx', 'const w = "minmax(0,70fr) minmax(0,30fr)";\nexport const C = () => <div className="grid" style={{ gridTemplateColumns: w }} />;', null],
  ['src/ui/KeyboardBar.tsx', 'const b = 0;\nexport const K = () => <div className="fixed" style={{ bottom: b }} />;', null],
];

async function selfTest() {
  const failures = [];
  for (const [path, source, expect] of CASES) {
    const dir = mkdtempSync(join(tmpdir(), 'nigari-check-ui-'));
    try {
      mkdirSync(join(dir, dirname(path)), { recursive: true });
      writeFileSync(join(dir, path), source);
      const { findings } = await scan([join(dir, 'src')], dir);
      if (expect === null) {
        if (findings.length) failures.push(`${path} written the right way was refused:\n    ${findings.join('\n    ')}`);
      } else if (!findings.some((f) => expect.test(f))) {
        failures.push(`${source.split('\n').at(-1)}\n    expected ${expect}, got: ${findings.join('; ') || 'nothing'}`);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  // The catalogue and README rule, on a component with neither, with each
  // alone, and with both.
  const component = 'export const Thing = () => <span className="text-sm" />;';
  const listed = "import { Thing } from '../src/ui/Thing';";
  const COVERAGE = [
    [{}, [/not in the catalogue/, /no entry in src\/ui\/README\.md/]],
    [{ 'catalog/main.tsx': listed }, [/no entry in src\/ui\/README\.md/]],
    [{ 'catalog/main.tsx': listed.replaceAll("'", '"') }, [/no entry in src\/ui\/README\.md/]],
    [{ 'src/ui/README.md': '# ui\n\n## Thing\n' }, [/not in the catalogue/]],
    [{ 'catalog/main.tsx': listed, 'src/ui/README.md': '# ui\n\n## Thing\n' }, []],
  ];
  for (const [extra, expect] of COVERAGE) {
    const dir = mkdtempSync(join(tmpdir(), 'nigari-check-ui-'));
    try {
      for (const [path, source] of Object.entries({ 'src/ui/Thing.tsx': component, ...extra })) {
        mkdirSync(join(dir, dirname(path)), { recursive: true });
        writeFileSync(join(dir, path), source);
      }
      const findings = coverage(dir);
      const what = Object.keys(extra).join(' and ') || 'neither';
      if (findings.length !== expect.length || !expect.every((re) => findings.some((f) => re.test(f)))) {
        failures.push(`a component with ${what}: expected ${expect.join(', ') || 'no finding'}, got: ${findings.join('; ') || 'nothing'}`);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  if (failures.length) {
    console.error(`check-ui self-test: ${failures.length} case(s) went the wrong way\n  ` + failures.join('\n  '));
    process.exit(1);
  }
  const passes = CASES.filter((c) => c[2] === null).length;
  console.log(`  check-ui self-test: ${CASES.length - passes} refusals and ${passes} passes, and the catalogue/README rule both ways, as expected`);
}

if (process.argv.includes('--self-test')) {
  await selfTest();
} else {
  const scanned = await scan([join(root, 'src'), join(root, 'catalog')], root);
  const findings = [...scanned.findings, ...coverage(root)];
  const { classes } = scanned;
  if (findings.length) {
    console.error(`check-ui: ${findings.length} problem(s) (spec 032; rules in src/ui/README.md)\n  ` + findings.join('\n  '));
    process.exit(1);
  }
  console.log(`  check-ui: ${classes} classes, every one a token; no component restyled, no raw control; every component catalogued and described`);
}
