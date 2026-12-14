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

// Spec 033 T068: spec 030's outside writes, against the new editor (SC-004).
// An agent's edit, a find-and-replace and a restore arrive in the open
// editor while a person types: only the blocks they change, no reload, the
// caret where it was, and undo takes back the person's typing, never the
// write. A second editor sees each write once, two writes in a row arrive
// in the order they committed, and a page nobody has open takes today's
// path. Spec 030's readers-only room and timeout reset are the server's,
// in either shape (server/outside_write_test.go).
//
// The fixture is next-editor.mjs's: set up, stopped, converted with
// `nigari convert-blocks`, started again with the setting. Needs
// web-next/dist built (make build).

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const temp = await mkdtemp(join(tmpdir(), 'nigari-next-outside-'));
const data = join(temp, 'data');
const owner = { name: 'Ann Writer', email: 'ann@example.test', password: 'next-editor-test-1' };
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
const UNDO = process.platform === 'darwin' ? 'Meta+z' : 'Control+z';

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
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, locale: 'en-US' });
  const page = await signIn(ctx, base, owner);
  const api = async (method, path, body) => {
    const res = await ctx.request.fetch(base + path, { method, data: body, headers: { Origin: base } });
    assert(res.ok(), `${method} ${path}: HTTP ${res.status()} ${await res.text()}`);
    return res.headers()['content-type']?.includes('json') ? res.json() : res.text();
  };

  const workspace = (await api('GET', '/api/workspaces'))[0];
  const paragraphs = ['Paragraph 1', 'Paragraph 2', 'Paragraph 3', 'Paragraph 4', 'Paragraph 5'];
  const doc = await api('POST', '/api/pages', { title: 'Shared draft', workspaceId: workspace.id });
  await api('PATCH', `/api/pages/${doc.id}`, {
    content: { format: 'plate', blocks: paragraphs.map((text, i) => ({ type: 'p', id: `p${i}`, children: [{ text }] })) },
  });
  const { token } = await api('POST', '/api/tokens', { name: 'agent', scope: 'write' });
  const mcp = async (name, args) => {
    const res = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
    });
    const { result } = await res.json();
    assert(!result.isError, `${name} failed: ${result.content?.[0]?.text}`);
    return result;
  };
  // A top-level block, by its place: each is the handle's wrapper.
  const block = (p, i) => editorOf(p).locator(':scope > *').nth(i);
  const text = async (p) => editorOf(p).innerText();
  const count = (s, part) => s.split(part).length - 1;

  await page.goto(`${base}/p/${doc.id}`);
  await editorOf(page).getByText('Paragraph 1', { exact: true }).waitFor();
  // A page that reloads, or an editor that remounts, replaces the editor's
  // root. A block a write changes is drawn anew (removed and inserted), so
  // only an untouched one keeps its element: the second, here.
  await page.evaluate(() => {
    window.__root = document.querySelector('[aria-label="Page text"]');
    window.__second = document.querySelectorAll('[aria-label="Page text"] > *')[1];
  });
  // Saves while typing, counted: one waits until the person pauses.
  const saves = [];
  page.on('request', (r) => r.method() === 'PATCH' && r.url().includes(`/api/pages/${doc.id}`) && saves.push(r.url()));
  await editorOf(page).getByText('Paragraph 1', { exact: true }).click();
  await page.keyboard.press('End');
  await page.keyboard.type(' typed');
  // None yet (#1386): every key used to save the whole page at once, as the
  // page screen's re-render on each key restarted the autosave's effect.
  // Then the typing below was stored before the agent's write and counted
  // as the write's own change, which won over it.
  assert.equal(saves.length, 0, `typing saved the page ${saves.length} times before the pause`);

  // The agent rewrites the page with one block changed, from the body it
  // read: the typing is not saved yet, so it is not in that body either.
  const markdown = [...paragraphs.slice(0, 4), 'Paragraph five, fixed by an agent'].join('\n\n');
  const sent = Date.now();
  await mcp('write_content', { page_id: doc.id, markdown, mode: 'replace' });
  await eventually(async () => (await block(page, 4).innerText()).includes('fixed by an agent'));
  const took = Date.now() - sent;
  assert(took < 2000, `the edit took ${took} ms to arrive, want under 2 s (spec 030 SC-002)`);
  assert(await page.evaluate(() => window.__root.isConnected), 'the editor was reloaded');
  assert(await page.evaluate(() => window.__second.isConnected), 'a block the write did not change was drawn anew');
  // The caret stayed where the person left it: their next keys land there.
  await page.keyboard.type(' more');
  assert.equal(await block(page, 0).innerText(), 'Paragraph 1 typed more');

  // Undo takes back the person's typing, never the agent's edit (FR-004).
  await page.keyboard.press(UNDO);
  await eventually(async () => (await block(page, 0).innerText()) === 'Paragraph 1 typed');
  assert((await block(page, 4).innerText()).includes('fixed by an agent'), "undo took back the agent's edit");
  await page.keyboard.type(' again');

  // A second editor sees the edit once (FR-005), and an append made now
  // reaches both without either reloading.
  const second = await ctx.newPage();
  await second.goto(`${base}/p/${doc.id}`);
  await editorOf(second).getByText('Paragraph 2', { exact: true }).waitFor();
  await mcp('write_content', { page_id: doc.id, markdown: 'Added at the end by an agent' });
  for (const p of [page, second]) {
    await eventually(async () => (await text(p)).includes('Added at the end'));
    const all = await text(p);
    assert.equal(count(all, 'fixed by an agent'), 1, 'the edit shows more than once');
    assert.equal(count(all, 'Added at the end'), 1, 'the append shows more than once');
  }
  assert(await page.evaluate(() => window.__root.isConnected), 'the append reloaded the editor');

  // Two writes in a row arrive in the order they committed: the second
  // builds on the first, so the other order would lose a line.
  await mcp('write_content', { page_id: doc.id, markdown: 'First of two' });
  await mcp('write_content', { page_id: doc.id, markdown: 'Second of two' });
  for (const p of [page, second]) {
    await eventually(async () => {
      const all = await text(p);
      return all.includes('Second of two') && all.indexOf('First of two') >= 0 && all.indexOf('First of two') < all.indexOf('Second of two');
    });
  }

  // Once the editors have saved, the stored page is what they show (SC-004).
  await eventually(async () => {
    const body = JSON.stringify((await api('GET', `/api/pages/${doc.id}`)).content);
    return body.includes('Paragraph 1 typed again') && body.includes('fixed by an agent') && body.includes('Second of two');
  });

  // Every outside write behaves the same (spec 030 US2): a find-and-replace
  // and a restore over REST arrive live too, with the caret where it was.
  // The caret goes into a block neither write touches: the restore takes
  // block 1 back to its first text, and a caret in a block a write changes
  // moves with it, which is expected.
  await editorOf(page).getByText('Paragraph 2', { exact: true }).click();
  await page.keyboard.press('End');
  await api('POST', `/api/pages/${doc.id}/edits`, { edits: [{ old: 'Paragraph 3', new: 'Paragraph three, replaced' }] });
  await eventually(async () => (await block(page, 2).innerText()).includes('Paragraph three, replaced'));
  const revisions = await api('GET', `/api/pages/${doc.id}/revisions`);
  const oldest = revisions[revisions.length - 1];
  await api('POST', `/api/pages/${doc.id}/revisions/${oldest.id}/restore`);
  await eventually(async () => !(await text(page)).includes('Paragraph three, replaced'));
  assert(await page.evaluate(() => window.__root.isConnected), 'a find-and-replace or a restore reloaded the editor');
  await page.keyboard.type('!');
  assert.equal(await block(page, 1).innerText(), 'Paragraph 2!', 'the caret moved during the restore');

  // Nobody has the page open (spec 030 US3): today's path, and the next
  // editor shows the new text.
  await second.close();
  await page.goto(`${base}/`);
  await mcp('write_content', { page_id: doc.id, markdown: 'Written while the page was closed' });
  await page.goto(`${base}/p/${doc.id}`);
  await eventually(async () => (await text(page)).includes('Written while the page was closed'));

  console.log(`next-editor-outside: an agent's edit arrived live in ${took} ms; the typing, the caret and undo were kept.`);
} finally {
  await browser?.close();
  await stop(server);
  await rm(temp, { recursive: true, force: true });
}
