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

// Spec 033 slice 2: the new frontend's editor (web-next/, NIGARI_NEXT=1) on a
// converted instance.
// T041: two browsers typing into one page end with the same text within a
// second (SC-006); a reload keeps it; typing while offline reaches the other
// browser once the connection is back; a reader sees the page and cannot
// type; every default block can be made from the slash menu.
// T042: a tab holding an old generation does not write it over an outside
// write (spec 030's guard, on the new provider): the page shows the new
// text and the stored body keeps it.
// T043: the toolbar, the slash menu and leaving the text, by keyboard alone.
//
// Its own fixture, as next-frontend.mjs has: the instance is set up, stopped,
// converted with `nigari convert-blocks`, and started again with the setting.
// Needs web-next/dist built (make build).

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const temp = await mkdtemp(join(tmpdir(), 'nigari-next-editor-'));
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

// A paragraph of the new shape, as the server stores it.
const para = (id, text) => ({ type: 'p', id, children: [{ text }] });

async function signIn(context, base, who) {
  const page = await context.newPage();
  await page.goto(base);
  await page.getByLabel('Email').fill(who.email);
  await page.getByLabel('Password').fill(who.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('heading', { name: 'Pages' }).waitFor();
  return page;
}

// By its label: Slate gives the text the textbox role only where it can be
// edited, and a reader's is not.
const editorOf = (page) => page.getByLabel('Page text', { exact: true });
// The page's text as it is read: without other people's caret labels, which
// are drawn inside the text but hidden from reading (ui/RemoteCursor.tsx),
// and without the zero-width characters Slate and the caret keep there.
const textOf = (page) =>
  editorOf(page).evaluate((el) => {
    const copy = el.cloneNode(true);
    copy.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
    document.body.append(copy);
    const text = copy.innerText;
    copy.remove();
    return text.replace(/[\uFEFF\u2060]/g, '');
  });

/** Puts the caret at the very end of the page's text. */
async function toEnd(page) {
  // Focused, not clicked: the middle of the page can be a media block's
  // link field, which would take the typing.
  await editorOf(page).focus();
  await page.keyboard.press('Control+End');
}

try {
  const binary = join(temp, process.platform === 'win32' ? 'nigari.exe' : 'nigari');
  const build = spawnSync(process.env.GO_BINARY || 'go', ['build', '-o', binary, '.'], { cwd: root, encoding: 'utf8' });
  assert.equal(build.status, 0, build.stderr || String(build.error || 'Build failed'));
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;

  // Set up on the current frontend, then convert the stopped instance.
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
  const ctxA = await newContext();
  const ctxB = await newContext();
  const pageA = await signIn(ctxA, base, owner);
  const pageB = await signIn(ctxB, base, owner);
  const api = async (method, path, body) => {
    const res = await ctxA.request.fetch(base + path, { method, data: body, headers: { Origin: base } });
    assert(res.ok(), `${method} ${path}: HTTP ${res.status()} ${await res.text()}`);
    return res.json();
  };
  const workspace = (await api('GET', '/api/workspaces'))[0];
  await api('POST', '/api/users', { ...reader, workspaces: [{ id: workspace.id, role: 'viewer' }] });

  // A page with a body in the new shape. POST /api/pages makes an empty
  // page; the body is a content write after it.
  async function makePage(title, blocks) {
    const page = await api('POST', '/api/pages', { title, workspaceId: workspace.id });
    if (blocks) await api('PATCH', `/api/pages/${page.id}`, { content: { format: 'plate', blocks } });
    return page;
  }
  const stored = async (id) => (await api('GET', `/api/pages/${id}`)).content;

  const doc = await makePage('Written together', [para('a1', 'First line from the server.')]);

  // --- The page list opens the page; the stored body is the editor's text.
  await pageA.reload();
  await pageA.getByRole('link', { name: /Written together/ }).click();
  await editorOf(pageA).waitFor();
  await eventually(async () => (await textOf(pageA)).includes('First line from the server.'));
  await pageB.goto(`${base}/p/${doc.id}`);
  await editorOf(pageB).waitFor();
  await eventually(async () => (await textOf(pageB)).includes('First line from the server.'));

  // --- Two browsers type at once; both end with the same text within 1 s.
  await toEnd(pageA);
  await pageA.keyboard.press('Enter');
  await toEnd(pageB);
  await pageB.keyboard.press('Enter');
  await Promise.all([
    pageA.keyboard.type('Alpha typed in the first browser', { delay: 15 }),
    pageB.keyboard.type('Beta typed in the second browser', { delay: 15 }),
  ]);
  const typed = Date.now();
  await eventually(async () => {
    const [a, b] = [await textOf(pageA), await textOf(pageB)];
    return a === b && a.includes('Alpha typed') && a.includes('Beta typed');
  }).catch(async (e) => {
    console.error('first browser:', JSON.stringify(await textOf(pageA)), '\nsecond browser:', JSON.stringify(await textOf(pageB)));
    throw e;
  });
  const converged = Date.now() - typed;
  assert(converged < 1000, `both browsers had the same text after ${converged} ms, not within 1 s (SC-006)`);

  // The same account in two browsers is one person in the top bar.
  assert.equal(await pageA.getByRole('img', { name: `On this page: ${owner.name}`, exact: true }).count(), 1, 'one avatar for one account, however many browsers');

  // --- The autosave stores it in the new shape, and a reload shows it.
  await eventually(async () => {
    const body = await stored(doc.id);
    const text = JSON.stringify(body);
    return body?.format === 'plate' && text.includes('Alpha typed') && text.includes('Beta typed');
  });
  await pageA.getByRole('status').filter({ hasText: 'Saved' }).waitFor();
  const beforeReload = await textOf(pageA);
  await pageB.reload();
  await editorOf(pageB).waitFor();
  await eventually(async () => (await textOf(pageB)) === beforeReload);

  // --- Typing while offline reaches the other browser after reconnecting.
  await ctxB.setOffline(true);
  await toEnd(pageB);
  await pageB.keyboard.press('Enter');
  await pageB.keyboard.type('Written while offline');
  await pageA.waitForTimeout(500);
  assert(!(await textOf(pageA)).includes('Written while offline'), 'an offline browser cannot have sent its text');
  await ctxB.setOffline(false);
  await eventually(async () => (await textOf(pageA)).includes('Written while offline'));
  await eventually(async () => (await textOf(pageA)) === (await textOf(pageB)));

  // --- A reader sees the page and cannot type into it.
  const ctxR = await newContext();
  const pageR = await signIn(ctxR, base, reader);
  await pageR.goto(`${base}/p/${doc.id}`);
  await editorOf(pageR).waitFor();
  await eventually(async () => (await textOf(pageR)).includes('Written while offline'));
  assert.equal(await editorOf(pageR).getAttribute('contenteditable'), 'false', "a reader's page is not editable");
  await pageR.getByText('Can view').waitFor();
  const readerSees = await textOf(pageR);
  await editorOf(pageR).click();
  await pageR.keyboard.type('A reader cannot write this');
  await pageR.waitForTimeout(300);
  assert.equal(await textOf(pageR), readerSees, 'typing changed nothing on the reader side');
  assert(!(await textOf(pageA)).includes('A reader cannot write this'));
  await ctxR.close();

  // --- Every default block from the slash menu (data-model.md).
  // The words each block is found by; one per block, unique in the menu.
  const kinds = [
    ['paragraph', 'p'], ['h1', 'h1'], ['h2', 'h2'], ['h3', 'h3'],
    ['bullet', 'disc'], ['numbered', 'decimal'], ['todo', 'todo'],
    ['toggle', 'toggle'], ['quote', 'blockquote'],
    ['divider', 'hr'], ['image', 'img'], ['video', 'video'], ['audio', 'audio'], ['attachment', 'file'],
    // Last: Enter inside a code block adds a line, not a block.
    ['snippet', 'code_block'],
  ];
  const blocks = await makePage('Every block', [para('b0', 'Blocks below.')]);
  await pageA.goto(`${base}/p/${blocks.id}`);
  await editorOf(pageA).waitFor();
  await eventually(async () => (await textOf(pageA)).includes('Blocks below.'));
  for (const [query, kind] of kinds) {
    await toEnd(pageA);
    // A void block (divider, media) leaves the caret in an empty paragraph
    // after it: no new line needed there.
    const last = await pageA.evaluate(() => document.querySelector('[data-slate-editor] > :last-child')?.textContent?.replace(/﻿/g, '') ?? '');
    if (last.trim() !== '') await pageA.keyboard.press('Enter');
    await pageA.keyboard.type(`/${query}`);
    await pageA.getByRole('listbox', { name: 'Blocks' }).waitFor({ timeout: 5000 }).catch(async (e) => {
      await pageA.screenshot({ path: join(tmpdir(), 'next-editor-slash.png') });
      console.error(`no slash menu for "/${query}"; the page reads:`, JSON.stringify(await textOf(pageA)));
      throw e;
    });
    await pageA.keyboard.press('Enter');
    await pageA.getByRole('listbox', { name: 'Blocks' }).waitFor({ state: 'detached' });
    if (!['hr', 'img', 'video', 'audio', 'file'].includes(kind)) await pageA.keyboard.type(`A ${kind} block`);
  }
  await eventually(async () => {
    const body = await stored(blocks.id);
    if (body?.format !== 'plate') return false;
    const found = new Set(body.blocks.flatMap((b) => [b.type, b.listStyleType].filter(Boolean)));
    return kinds.every(([, kind]) => found.has(kind));
  });
  // No block keeps the "/query" that made it.
  assert(!JSON.stringify(await stored(blocks.id)).includes('/'), 'the slash and its query are taken out of the text');

  // A table is made in a page of its own: its caret goes into a cell.
  const tablePage = await makePage('A table', [para('t0', '')]);
  await pageA.goto(`${base}/p/${tablePage.id}`);
  await editorOf(pageA).waitFor();
  await toEnd(pageA);
  await pageA.keyboard.type('/table');
  await pageA.keyboard.press('Enter');
  await pageA.keyboard.type('First cell');
  await eventually(async () => {
    const body = await stored(tablePage.id);
    return body?.format === 'plate' && body.blocks.some((b) => b.type === 'table') && JSON.stringify(body).includes('First cell');
  });

  // A table of four columns with no stored widths fits the text column, as
  // in web/ (#1394): each cell's floor was the popover's 320 px, and the
  // fourth column was out of sight until the table was scrolled sideways.
  const wideCell = (text) => ({ type: 'td', children: [{ type: 'p', children: [{ text }] }] });
  const wideRow = (...texts) => ({ type: 'tr', children: texts.map(wideCell) });
  const wide = await makePage('Four columns', [
    { type: 'table', id: 'w0', children: [wideRow('On site', 'In episode', 'Segment', 'What happens'), wideRow('09:00', '-', 'Setup', 'Meet the owner')] },
  ]);
  await pageA.goto(`${base}/p/${wide.id}`);
  await editorOf(pageA).waitFor();
  const fit = await pageA.locator('table').first().evaluate((t) => ({
    table: t.getBoundingClientRect().width,
    box: t.parentElement.clientWidth,
  }));
  assert(fit.table <= fit.box, `a four-column table fits the page (${fit.table} px in ${fit.box} px)`);
  await pageA.getByText('What happens').waitFor();
  // A nested list item's bullet moves with its text (#1395): the indent was a
  // margin on the block inside the marker, so every level's bullet stayed in
  // the first column. An indented paragraph keeps its own margin.
  const bullet = (id, text, indent) => ({ type: 'p', id, listStyleType: 'disc', indent, children: [{ text }] });
  const nested = await makePage('Nested', [
    bullet('n1', 'Top item', 1),
    bullet('n2', 'Second level', 2),
    bullet('n3', 'Third level', 3),
    { type: 'p', id: 'n4', indent: 1, children: [{ text: 'Indented paragraph' }] },
  ]);
  await pageA.goto(`${base}/p/${nested.id}`);
  await editorOf(pageA).waitFor();
  await pageA.getByText('Third level').waitFor();
  const geometry = await pageA.evaluate(() => {
    const at = (text) => [...document.querySelectorAll('[data-slate-node="element"]')].find((n) => n.textContent === text);
    const left = (n) => Math.round(n.getBoundingClientRect().left);
    return ['Top item', 'Second level', 'Third level'].map((text) => {
      const el = at(text);
      return { list: left(el.closest('ul')), text: left(el) };
    }).concat([{ text: left(at('Indented paragraph')), list: left(document.querySelector('[data-slate-editor]')) }]);
  });
  const [top, second, third, indented] = geometry;
  assert.equal(second.list - top.list, 24, `a second-level bullet sits one gutter in (${JSON.stringify(geometry)})`);
  assert.equal(third.list - second.list, 24, 'and a third-level one another');
  for (const level of [top, second, third]) assert.equal(level.text - level.list, 24, 'the text one gutter after its own bullet');
  assert.equal(indented.text - indented.list, 24, 'an indented paragraph keeps its indent');

  // --- Opening a page again and editing it keeps every block's id (#1364).
  // The shared document got each split before Plate gave the new block its
  // own id, and each inserted block with Plate's `_id` mark: the next open
  // read that document, and its first save stored every id one block down,
  // so comments and links pointed at the wrong block.
  const idsPage = await makePage('Ids kept', [para('k0', 'one')]);
  await pageA.goto(`${base}/p/${idsPage.id}`);
  await editorOf(pageA).waitFor();
  await eventually(async () => (await textOf(pageA)).includes('one'));
  await toEnd(pageA);
  await pageA.keyboard.press('Enter');
  await pageA.keyboard.type('two');
  await pageA.keyboard.press('Enter');
  await pageA.keyboard.type('/divider');
  await pageA.getByRole('listbox', { name: 'Blocks' }).waitFor();
  await pageA.keyboard.press('Enter');
  await pageA.getByRole('listbox', { name: 'Blocks' }).waitFor({ state: 'detached' });
  await pageA.keyboard.type('three');
  const idsOf = async () => (await stored(idsPage.id)).blocks.map((b) => b.id);
  // The stored body unchanged for longer than the autosave's 1.5 s wait,
  // after the text arrived: a status that says "Saved" may still be the one
  // from before the last save.
  let firstIds = '';
  let since = Date.now();
  await eventually(async () => {
    const body = JSON.stringify(await stored(idsPage.id));
    if (body !== firstIds) [firstIds, since] = [body, Date.now()];
    return body.includes('three') && Date.now() - since >= 2000;
  });
  firstIds = JSON.parse(firstIds).blocks.map((b) => b.id);
  assert.equal(firstIds.length, 4, `four blocks stored: ${JSON.stringify(firstIds)}`);
  assert.equal(new Set(firstIds).size, 4, `every block has an id of its own: ${JSON.stringify(firstIds)}`);
  // Opened again, from the shared document the server keeps.
  await pageA.goto(base);
  await pageA.getByRole('heading', { name: 'Pages' }).waitFor();
  await pageA.goto(`${base}/p/${idsPage.id}`);
  await editorOf(pageA).waitFor();
  await eventually(async () => (await textOf(pageA)).includes('three'));
  await editorOf(pageA).getByText('one', { exact: true }).click();
  await pageA.keyboard.press('End');
  await pageA.keyboard.type('!');
  await eventually(async () => JSON.stringify(await stored(idsPage.id)).includes('one!'));
  assert.deepEqual(await idsOf(), firstIds, 'the first edit after opening the page again keeps every id');
  assert(!JSON.stringify(await stored(idsPage.id)).includes('"_id"'), 'no block is stored with Plate\'s _id mark');

  // --- T042: an old generation is not written over an outside write.
  // The tab's collab socket goes through a route, so the test can cut it for
  // real. Offline mode alone leaves an open socket open, and the server, which
  // finds a dead peer only after its 30 s ping timeout, still picks the tab
  // to apply the write: then nothing is stale, and the write is merged.
  let cut = false;
  let socket = null;
  await pageA.routeWebSocket(/\/collab/, (ws) => {
    if (cut) return ws.close();
    socket = ws;
    ws.connectToServer();
  });
  const guarded = await makePage('Outside write', [para('g1', 'Before the outside write.')]);
  await pageA.goto(`${base}/p/${guarded.id}`);
  await editorOf(pageA).waitFor();
  await eventually(async () => (await textOf(pageA)).includes('Before the outside write.'));
  // The tab loses its connection and goes on typing: its copy is of the
  // document as it was. Offline too, so its autosave cannot land either.
  await ctxA.setOffline(true);
  cut = true;
  await socket.close();
  await toEnd(pageA);
  await pageA.keyboard.press('Enter');
  await pageA.keyboard.type('Typed on the old document');
  // Meanwhile the page is rewritten from outside (an agent, a restore).
  const outside = await fetch(`${base}/api/pages/${guarded.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Origin: base, Cookie: (await ctxB.cookies()).map((c) => `${c.name}=${c.value}`).join('; ') },
    body: JSON.stringify({ content: { format: 'plate', blocks: [para('g2', 'Written from outside.')] } }),
  });
  assert(outside.ok, `outside write: HTTP ${outside.status}`);
  cut = false;
  await ctxA.setOffline(false);
  // The tab comes back to the new document, and its old copy is not stored
  // over it (the server keeps that copy in the page's history instead).
  await eventually(async () => (await textOf(pageA)).includes('Written from outside.'));
  await pageA.waitForTimeout(2500); // past the autosave's debounce
  const after = JSON.stringify(await stored(guarded.id));
  assert(after.includes('Written from outside.'), 'the outside write stays');
  assert(!after.includes('Typed on the old document'), 'the old copy was not written over it');
  await pageA.unrouteAll();

  // --- An outside write to a page open and connected is applied in place
  // (spec 030 on the new editor): no reset, and text typed in another block
  // stays. Before, nobody answered the server, which reset the page after 5 s.
  const applied = await makePage('Applied in place', [para('o1', 'Kept block.'), para('o2', 'Old wording.')]);
  await pageA.goto(`${base}/p/${applied.id}`);
  await editorOf(pageA).waitFor();
  await eventually(async () => (await textOf(pageA)).includes('Old wording.'));
  // The typing is held back from the stored body until the write has been
  // sent: the write is built from what is stored, and an autosave landing
  // between that read and the write made the write's first block older
  // than the server's, so the write rightly put it back and the typing went
  // (#1367: 2 failures in 13 runs, caught on the third try in 60 with the
  // timing forced). Held, the case is the one this step is about every time.
  // Every save of the page is held, the autosave and any the outside write
  // sets off, until the release below, which lets all of them go.
  const held = [];
  let releasing = false;
  const autosave = (url) => new URL(url).pathname === `/api/pages/${applied.id}`;
  await pageA.route(autosave, (route) => (route.request().method() === 'PATCH' && !releasing ? held.push(route) : route.continue()));
  // A click in the text and End, then waited for: End pressed straight after
  // focus() was sometimes ignored, and the words went in at the start.
  await editorOf(pageA).getByText('Kept block.', { exact: true }).click();
  await pageA.keyboard.press('End');
  await pageA.keyboard.type(' Typed here.');
  await eventually(async () => (await textOf(pageA)).includes('Kept block. Typed here.'));
  // The write changes the second block of what is stored, and the typing is
  // not stored yet: the first block is not its business.
  const current = await stored(applied.id);
  assert(!JSON.stringify(current).includes('Typed here.'), 'the typing is not stored when the write is made');
  const t0 = Date.now();
  const rewrite = await fetch(`${base}/api/pages/${applied.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Origin: base, Cookie: (await ctxB.cookies()).map((c) => `${c.name}=${c.value}`).join('; ') },
    body: JSON.stringify({ content: { format: 'plate', blocks: [current.blocks[0], para('o2', 'New wording.')] } }),
  });
  assert(rewrite.ok, `outside write: HTTP ${rewrite.status}`);
  await eventually(async () => (await textOf(pageA)).includes('New wording.'));
  assert(Date.now() - t0 < 4000, `applied in ${Date.now() - t0} ms, before the server's 5 s reset`);
  assert((await textOf(pageA)).includes('Kept block. Typed here.'), 'text typed in another block stays');
  // Let the held saves go: the typing reaches the stored body beside the
  // write (refused as catching up first if it names the older generation,
  // then sent again). From here the route lets every save through, so a
  // save sent again while it is being taken away is not held for ever.
  releasing = true;
  for (const route of held) await route.continue();
  await pageA.unroute(autosave);
  await eventually(async () => {
    const text = JSON.stringify(await stored(applied.id));
    return text.includes('Kept block. Typed here.') && text.includes('New wording.');
  });

  // The other order: the typing is stored before the write is made, so the
  // write is built from a body that has it, and keeps it.
  const settled = await makePage('Applied after a save', [para('s1', 'Kept block.'), para('s2', 'Old wording.')]);
  await pageA.goto(`${base}/p/${settled.id}`);
  await editorOf(pageA).waitFor();
  await eventually(async () => (await textOf(pageA)).includes('Old wording.'));
  await editorOf(pageA).getByText('Kept block.', { exact: true }).click();
  await pageA.keyboard.press('End');
  await pageA.keyboard.type(' Typed here.');
  await eventually(async () => JSON.stringify(await stored(settled.id)).includes('Kept block. Typed here.'));
  const saved = await stored(settled.id);
  const rewriteSaved = await fetch(`${base}/api/pages/${settled.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Origin: base, Cookie: (await ctxB.cookies()).map((c) => `${c.name}=${c.value}`).join('; ') },
    body: JSON.stringify({ content: { format: 'plate', blocks: [saved.blocks[0], para('s2', 'New wording.')] } }),
  });
  assert(rewriteSaved.ok, `outside write after a save: HTTP ${rewriteSaved.status}`);
  await eventually(async () => (await textOf(pageA)).includes('New wording.'));
  assert((await textOf(pageA)).includes('Kept block. Typed here.'), 'text typed and stored before the write stays');

  // --- A stored javascript: link is drawn without an address.
  const linked = await makePage('A bad link', [
    { type: 'p', id: 'l1', children: [{ type: 'a', url: 'javascript:alert(1)', children: [{ text: 'click me' }] }] },
  ]);
  await pageA.goto(`${base}/p/${linked.id}`);
  await editorOf(pageA).waitFor();
  await eventually(async () => (await textOf(pageA)).includes('click me'));
  assert.equal(await pageA.locator('a', { hasText: 'click me' }).getAttribute('href'), null, 'a javascript: link has no href');

  // --- T043: the editor by keyboard alone.
  const keys = await makePage('By keyboard', [para('k1', 'Select me'), para('k2', 'Second')]);
  await pageA.goto(`${base}/p/${keys.id}`);
  await editorOf(pageA).waitFor();
  const active = () => pageA.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent);
  await editorOf(pageA).focus();
  await pageA.keyboard.press('Control+Home');
  await pageA.keyboard.press('Shift+End');
  // A selection opens the text toolbar; Alt+F10 goes into it, the arrows
  // along it, and Escape back to the text with the selection kept.
  await pageA.getByRole('toolbar', { name: 'Text' }).waitFor();
  await pageA.keyboard.press('Alt+F10');
  assert.equal(await active(), 'Bold', 'Alt+F10 moves focus to the toolbar');
  await pageA.keyboard.press('ArrowRight');
  assert.equal(await active(), 'Italic', 'the arrows move along the toolbar');
  await pageA.keyboard.press('Enter');
  await pageA.keyboard.press('Escape');
  assert.equal(await active(), 'Page text', 'Escape puts focus back in the text');
  assert.equal(await pageA.evaluate(() => getSelection()?.toString()), 'Select me', 'with the selection as it was');
  await eventually(async () => JSON.stringify(await stored(keys.id)).includes('"italic":true'));
  // The slash menu closes on Escape and leaves focus in the text.
  await pageA.keyboard.press('Control+End');
  await pageA.keyboard.type(' /');
  await pageA.getByRole('listbox').waitFor();
  await pageA.keyboard.press('Escape');
  await eventually(async () => (await pageA.getByRole('listbox').count()) === 0); // Escape closes the slash menu
  assert.equal(await active(), 'Page text', 'focus stays in the text');
  // Shift+Tab leaves an unindented text for the page's header: no trap.
  await pageA.keyboard.press('Shift+Tab');
  assert.notEqual(await active(), 'Page text', 'Shift+Tab leaves the text');

  // --- Escape, then Tab, leaves the text from anywhere (#1365). Tab indents,
  // so before this the only way on from the text was back, and only from a
  // block that was not indented: a keyboard trap (WCAG 2.1.2).
  const indentOf = async () => (await stored(keys.id)).blocks.find((b) => b.id === 'k2').indent ?? 0;
  assert.equal(await editorOf(pageA).getAttribute('aria-description'), 'Press Escape, then Tab, to leave the text.', 'the way out is said');
  await toEnd(pageA);
  await pageA.keyboard.press('Tab');
  await pageA.keyboard.press('Tab');
  assert.equal(await active(), 'Page text', 'Tab alone indents and stays');
  await eventually(async () => (await indentOf()) === 2);
  await pageA.keyboard.press('Escape');
  await pageA.keyboard.press('Tab');
  assert.notEqual(await active(), 'Page text', 'Escape, then Tab, leaves the text');
  // Back in, from an indented block, Shift+Tab after Escape leaves too.
  await toEnd(pageA);
  await pageA.keyboard.press('Escape');
  await pageA.keyboard.press('Shift+Tab');
  assert.notEqual(await active(), 'Page text', 'Escape, then Shift+Tab, leaves an indented block');
  // Another key in between forgets the Escape: Tab indents again.
  await toEnd(pageA);
  await pageA.keyboard.press('Escape');
  await pageA.keyboard.press('ArrowRight');
  await pageA.keyboard.press('Tab');
  assert.equal(await active(), 'Page text', 'a key between Escape and Tab keeps Tab for indenting');
  // The leaving presses indented nothing, outdented nothing; the last Tab did.
  await eventually(async () => (await indentOf()) === 3);

  // And from a table cell, a code block and a list item, each with a Tab of
  // its own (next cell, two spaces, a deeper item): the review of #1365
  // found a table's Tab ran first and kept focus in the table.
  const cell = (id, text) => ({ type: 'td', id, children: [para(`${id}p`, text)] });
  const own = await makePage('Own Tabs', [
    { type: 'table', id: 'tb', children: [{ type: 'tr', id: 'tr1', children: [cell('c1', 'Cell one'), cell('c2', 'Cell two')] }] },
    { type: 'code_block', id: 'cb', children: [{ type: 'code_line', id: 'cl', children: [{ text: 'let code' }] }] },
    { type: 'p', id: 'li', listStyleType: 'disc', indent: 1, children: [{ text: 'An item' }] },
  ]);
  await pageA.goto(`${base}/p/${own.id}`);
  await editorOf(pageA).waitFor();
  await eventually(async () => (await textOf(pageA)).includes('An item'));
  const before = JSON.stringify((await stored(own.id)).blocks);
  for (const text of ['Cell one', 'let code', 'An item']) {
    for (const key of ['Tab', 'Shift+Tab']) {
      await editorOf(pageA).getByText(text, { exact: true }).click();
      await pageA.keyboard.press('End');
      await pageA.keyboard.press('Escape');
      await pageA.keyboard.press(key);
      assert.notEqual(await active(), 'Page text', `Escape, then ${key}, leaves "${text}"`);
    }
  }
  await pageA.waitForTimeout(2000); // past the autosave's wait: nothing to store
  assert.equal(JSON.stringify((await stored(own.id)).blocks), before, 'leaving changed no cell, code line or item');

  // Tab picks from the slash menu and indents nothing (#1369): Plate's own
  // Tab ran first and indented the block, then the menu made the pick.
  const picked = await makePage('Picked by Tab', [para('pt', 'one')]);
  await pageA.goto(`${base}/p/${picked.id}`);
  await editorOf(pageA).waitFor();
  await eventually(async () => (await textOf(pageA)).includes('one'));
  await toEnd(pageA);
  await pageA.keyboard.press('Enter');
  await pageA.keyboard.type('/head');
  await pageA.getByRole('listbox', { name: 'Blocks' }).waitFor();
  await pageA.keyboard.press('Tab');
  await pageA.getByRole('listbox', { name: 'Blocks' }).waitFor({ state: 'detached' });
  await pageA.keyboard.type('Title');
  await eventually(async () => JSON.stringify(await stored(picked.id)).includes('Title'));
  const heading = (await stored(picked.id)).blocks.find((b) => b.type === 'h1');
  assert(heading, 'Tab picked the heading');
  assert.equal(heading.indent ?? 0, 0, 'and did not indent it');

  console.log('next-editor: two browsers converge, reload, offline, reader, every block, old generation refused, outside write applied, bad link drawn inert, keyboard path');
} finally {
  await browser?.close();
  await stop(server);
  await rm(temp, { recursive: true, force: true });
}
