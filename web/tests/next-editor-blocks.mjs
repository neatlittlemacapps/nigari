import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { eventually } from './fixture.mjs';

// Spec 033 slice 3 (T054): the new editor's custom blocks on a converted
// instance (NIGARI_NEXT=1). Each is made from the slash menu (a page link
// with "[["), edited, and read back after a reload; its stored fields are
// the ones the server reads: the diagram's picture for print, the columns'
// widths for the export, the database embed's own views in `local`. A
// reader's filter of an embed stays theirs. The blocks' words in German,
// Spanish and Dutch.
//
// The fixture is next-editor.mjs's: set up, stopped, converted with
// `nigari convert-blocks`, started again with the setting. Needs
// web-next/dist built (make build).

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const temp = await mkdtemp(join(tmpdir(), 'nigari-next-blocks-'));
const data = join(temp, 'data');
const owner = { name: 'Ann Writer', email: 'ann@example.test', password: 'next-editor-test-1' };
const reader = { name: 'Rae Reader', email: 'rae@example.test', password: 'next-editor-test-2' };
let server;
let browser;

async function freePort() {
  const listener = createServer();
  listener.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const port = listener.address().port;
  await new Promise((done) => listener.close(done));
  return port;
}

const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('NIGARI_')));

async function start(binary, port, next) {
  const proc = spawn(binary, [], {
    env: { ...cleanEnv(), NIGARI_DATA: data, NIGARI_ADDR: `127.0.0.1:${port}`, ...(next ? { NIGARI_NEXT: '1' } : {}) },
    stdio: 'ignore',
  });
  await eventually(async () => {
    if (proc.exitCode !== null) throw new Error('Test server exited before becoming ready');
    try { return (await fetch(`http://127.0.0.1:${port}/api/health`)).ok; } catch { return false; }
  });
  return proc;
}

async function stop(proc) {
  if (!proc || proc.exitCode !== null) return;
  const exited = once(proc, 'exit');
  proc.kill('SIGTERM');
  const timer = setTimeout(() => proc.kill('SIGKILL'), 2000);
  await exited;
  clearTimeout(timer);
}

async function signIn(context, base, who) {
  const page = await context.newPage();
  await page.goto(base);
  await page.getByLabel('Email').fill(who.email);
  await page.getByLabel('Password').fill(who.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('heading', { name: 'Pages' }).waitFor();
  return page;
}

const editorOf = (page) => page.getByLabel('Page text', { exact: true });

/** The caret on the last block, from the keyboard: focused, not clicked,
 *  as a click in the middle could land in a block's own field. */
async function toEnd(page) {
  await editorOf(page).focus();
  await page.keyboard.press('Control+End');
}

/** A block from the slash menu, typed on the empty line at the end. */
async function slash(page, query) {
  await toEnd(page);
  await page.keyboard.type('/' + query);
  await page.getByRole('listbox', { name: 'Blocks' }).waitFor();
  await page.keyboard.press('Enter');
}

try {
  const binary = join(temp, process.platform === 'win32' ? 'nigari.exe' : 'nigari');
  const build = spawnSync(process.env.GO_BINARY || 'go', ['build', '-o', binary, '.'], { cwd: root, encoding: 'utf8' });
  assert.equal(build.status, 0, build.stderr || String(build.error || 'Build failed'));
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;

  server = await start(binary, port, false);
  const setup = await fetch(`${base}/api/setup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: base },
    body: JSON.stringify(owner),
  });
  assert(setup.ok, `setup: HTTP ${setup.status}`);
  await stop(server);
  const convert = spawnSync(binary, ['convert-blocks'], { env: { ...cleanEnv(), NIGARI_DATA: data }, encoding: 'utf8' });
  assert.equal(convert.status, 0, convert.stderr || convert.stdout);
  server = await start(binary, port, true);

  browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}) });
  const newContext = () => browser.newContext({ viewport: { width: 1200, height: 900 }, locale: 'en-US' });
  const ctx = await newContext();
  const page = await signIn(ctx, base, owner);
  const api = async (method, path, body) => {
    const res = await ctx.request.fetch(base + path, { method, data: body, headers: { Origin: base } });
    assert(res.ok(), `${method} ${path}: HTTP ${res.status()} ${await res.text()}`);
    return res.headers()['content-type']?.includes('json') ? res.json() : res.text();
  };
  const workspace = (await api('GET', '/api/workspaces'))[0];
  await api('POST', '/api/users', { ...reader, workspaces: [{ id: workspace.id, role: 'viewer' }] });

  // A database with a status, and three rows: two "To do", one in progress.
  const db = await api('POST', '/api/pages', { title: 'Roadmap', type: 'collection', workspaceId: workspace.id });
  const cfg = await api('GET', `/api/collections/${db.id}`);
  const status = cfg.schema.find((p) => p.type === 'status');
  const todo = status.options.find((o) => o.name === 'To do');
  const doing = status.options.find((o) => o.name === 'In progress');
  for (const [title, s] of [['Ship the editor', doing.id], ['Convert ten pages', todo.id], ['Trial on real data', todo.id]]) {
    await api('POST', '/api/pages', { parentId: db.id, title, props: { [status.id]: s } });
  }
  const target = await api('POST', '/api/pages', { title: 'Launch plan', workspaceId: workspace.id });

  const doc = await api('POST', '/api/pages', { title: 'Custom blocks', workspaceId: workspace.id });
  await api('PATCH', `/api/pages/${doc.id}`, { content: { format: 'plate', blocks: [{ type: 'h2', id: 'h', children: [{ text: 'Plan' }] }, { type: 'p', id: 'e', children: [{ text: '' }] }] } });
  await api('POST', '/api/pages', { title: 'A child page', workspaceId: workspace.id, parentId: doc.id });
  const stored = async () => (await api('GET', `/api/pages/${doc.id}`)).content.blocks;
  const block = async (type) => (await stored()).find((b) => b.type === type);

  await page.goto(`${base}/p/${doc.id}`);
  await editorOf(page).waitFor();

  // --- Made from the slash menu, then edited.
  await slash(page, 'toc');
  await page.getByRole('navigation', { name: 'Contents' }).getByText('Plan').waitFor();
  await slash(page, 'subpages');
  await page.getByRole('navigation', { name: 'Sub-pages' }).getByText('A child page').waitFor();

  await slash(page, 'bookmark');
  const address = page.getByLabel('Link address');
  await address.fill('https://example.org/report');
  await address.press('Enter');
  await page.locator('a[href="https://example.org/report"]').waitFor();

  await slash(page, 'diagram');
  // Drawn, and the picture written back with its renderer's revision.
  await eventually(async () => (await block('mermaid'))?.svg?.startsWith('<svg'));
  const firstDrawing = await block('mermaid');
  assert.equal(typeof firstDrawing.rev, 'number', 'the picture carries the revision it was drawn with');
  await page.getByRole('img', { name: 'Diagram' }).click();
  await page.getByRole('button', { name: 'Edit diagram' }).click();
  await page.getByLabel('Diagram (Mermaid)').fill('graph TD\n  A[Plan] --> B[Ship]');
  await page.keyboard.press('Escape');
  await eventually(async () => {
    const m = await block('mermaid');
    return m.code.includes('Ship') && m.svg !== firstDrawing.svg && m.svg.includes('Ship');
  });

  await slash(page, 'database');
  const pick = page.getByRole('combobox', { name: 'Choose a database' });
  await pick.fill('Road');
  await pick.press('Enter');
  await page.getByRole('tab', { name: 'Table' }).click();
  await page.getByRole('button', { name: 'Filter' }).click();
  await page.getByRole('button', { name: 'To do' }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Status is To do' }).waitFor();
  await eventually(async () => {
    const d = await block('database');
    if (d?.collectionId !== db.id) return false;
    const local = JSON.parse(d.local || '{}');
    // The old shape ({viewId, views: {}}) until the filter writes the new one.
    const open = Array.isArray(local.views) ? local.views.find((v) => v.id === local.viewId) : null;
    return local.v === 2 && open?.type === 'table' && JSON.stringify(open.filters?.[0]?.values) === JSON.stringify([todo.id]);
  });

  await slash(page, 'columns');
  await page.keyboard.type('Keep');
  const divider = page.getByRole('separator', { name: 'Column width' });
  await divider.focus();
  await page.keyboard.press('ArrowRight');
  await eventually(async () => (await block('column_group'))?.widths === '55,45');

  await toEnd(page);
  await page.keyboard.type('See [[Launch');
  await page.getByRole('option', { name: /Launch plan/ }).waitFor();
  await page.keyboard.press('Enter');
  // Part of the query in bold: the link is still made (review: the caret's
  // own leaf was measured, and nothing happened).
  await page.keyboard.press('Enter');
  await page.keyboard.type('Also [[Laun');
  await page.keyboard.press('Control+B');
  await page.keyboard.type('ch');
  await page.keyboard.press('Control+B');
  await page.getByRole('option', { name: /Launch plan/ }).waitFor();
  await page.keyboard.press('Enter');
  await eventually(async () => JSON.stringify(await stored()).split(`"pageId":"${target.id}"`).length === 3);
  // A slash inside a page title: only the page-link menu acts on Enter
  // (review: the slash menu opened too and turned the line into a block).
  await page.keyboard.press('Enter');
  await page.keyboard.type('[[Q1 / Q2');
  await page.getByRole('option', { name: /Create/ }).waitFor();
  assert.equal(await page.getByRole('listbox', { name: 'Blocks' }).count(), 0, 'the slash menu stays shut inside "[["');
  await page.keyboard.press('Enter');
  await eventually(async () => {
    const line = (await stored()).find((b) => JSON.stringify(b).includes('"label":"Q1 / Q2"'));
    return line?.type === 'p';
  });
  await page.keyboard.press('Enter');
  await page.keyboard.type('/callout');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Mind the gap');

  await eventually(async () => {
    const blocks = await stored();
    const text = JSON.stringify(blocks);
    return blocks.some((b) => b.type === 'callout' && text.includes('Mind the gap')) && text.includes(`"pageId":"${target.id}"`);
  });
  const blocks = await stored();
  for (const type of ['toc', 'subpages', 'bookmark', 'mermaid', 'database', 'column_group', 'callout']) {
    assert(blocks.some((b) => b.type === type), `a ${type} block is stored`);
  }
  assert.equal(blocks.find((b) => b.type === 'bookmark').url, 'https://example.org/report');
  assert.equal(blocks.find((b) => b.type === 'column_group').count, 2);

  // --- A reload draws each from what is stored.
  await page.getByRole('status').filter({ hasText: 'Saved' }).waitFor();
  await page.reload();
  await editorOf(page).waitFor();
  await page.getByRole('navigation', { name: 'Contents' }).getByText('Plan').waitFor();
  await page.getByRole('navigation', { name: 'Sub-pages' }).getByText('A child page').waitFor();
  await page.locator('a[href="https://example.org/report"]').waitFor();
  await page.getByRole('img', { name: 'Diagram' }).waitFor();
  assert.equal(await divider.getAttribute('aria-valuenow'), '55', 'the columns keep their split');
  await page.getByRole('button', { name: 'Status is To do' }).waitFor();
  const table = page.getByRole('table', { name: 'Roadmap' });
  await eventually(async () => (await table.getByRole('row').count()) === 3); // header + two "To do"
  await page.getByText('2 rows').waitFor();
  await editorOf(page).getByRole('link', { name: /Launch plan/ }).first().waitFor();
  await editorOf(page).getByText('Mind the gap').waitFor();

  // --- What the server reads from them: the export, and the print view.
  const md = await api('GET', `/api/export/${doc.id}`);
  assert(md.includes('```mermaid\ngraph TD\n  A[Plan] --> B[Ship]'), `the diagram's source in the Markdown:\n${md}`);
  assert(md.includes('width="55%"') && md.includes('width="45%"'), `the columns' widths in the Markdown:\n${md}`);
  assert(md.includes(`[Collection](/p/${db.id})`), 'the embed links its database');
  assert(md.includes(`[Launch plan](/p/${target.id})`), 'the page link');
  assert(md.includes('<https://example.org/report>'), 'the bookmark');
  assert(md.includes('> [!') && md.includes('Mind the gap'), 'the callout as an alert');
  const html = await api('GET', `/api/export/${doc.id}?format=html`);
  assert(html.includes('data:image/svg+xml'), 'the print view shows the stored picture, not the source');

  // --- A diagram that is not one names the line, never the parser's tokens
  // (ux-ui-audit of slice 3: "Expecting 'AMP', 'COLON', … got 'EOF'").
  const broken = await api('POST', '/api/pages', { title: 'Broken diagram', workspaceId: workspace.id });
  await api('PATCH', `/api/pages/${broken.id}`, { content: { format: 'plate', blocks: [{ type: 'mermaid', id: 'm', code: 'graph TD\n  A --> ', children: [{ text: '' }] }] } });
  const brokenTab = await ctx.newPage();
  await brokenTab.goto(`${base}/p/${broken.id}`);
  await brokenTab.getByText('This diagram has a mistake on line 3.').waitFor();
  assert.equal(await brokenTab.getByText('Expecting', { exact: false }).count(), 0, "the parser's token list is not shown");
  await brokenTab.close();

  // --- A reader's filter is theirs alone.
  const readerCtx = await newContext();
  const readerPage = await signIn(readerCtx, base, reader);
  await readerPage.goto(`${base}/p/${doc.id}`);
  await editorOf(readerPage).waitFor();
  const before = (await block('database')).local;
  await readerPage.getByRole('button', { name: 'Status is To do' }).click();
  await readerPage.getByRole('button', { name: 'In progress' }).click();
  await readerPage.keyboard.press('Escape');
  await readerPage.getByRole('button', { name: /only for you/ }).waitFor();
  await readerPage.getByText('3 rows').waitFor();
  await readerPage.waitForTimeout(1500);
  assert.equal((await block('database')).local, before, "a reader's filter is never stored");
  await readerCtx.close();

  // --- The blocks' words in German, Spanish and Dutch.
  for (const [language, rows, chip] of [
    ['de', '2 Zeilen', 'Status ist To do'],
    ['es', '2 filas', 'Status es To do'],
    ['nl', '2 rijen', 'Status is To do'],
  ]) {
    await api('PUT', '/api/me/prefs', { language });
    await page.reload();
    // The text's own label is translated too: found by Slate's mark.
    await page.locator('[data-slate-editor]').waitFor();
    await page.getByText(rows, { exact: true }).waitFor();
    await page.getByRole('button', { name: chip }).waitFor();
  }
  console.log('next-editor-blocks: ok');
} finally {
  await browser?.close();
  await stop(server);
  await rm(temp, { recursive: true, force: true });
}
