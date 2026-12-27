import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';

export async function eventually(check) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await check()) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('Expected state did not arrive within 10 seconds');
}

// A menu or list takes the focus a frame after it is on screen. A key pressed
// before that goes to what opened it: no person is that fast, a test is.
export const focusIn = (page, selector) => eventually(() => page.evaluate((s) => !!document.activeElement?.closest(s), selector));

// Opens a table row as its view says, through its Open button (spec 026): a
// click on a row's name renames it now. The button shows on hover; the
// pointer goes to the cell's start, which a side peek never covers. `scope`
// is the page or a part of it (a peek, an embed).
export async function openTableRow(scope, title) {
  const page = typeof scope.page === 'function' ? scope.page() : scope;
  const exact = new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
  const cell = scope.locator('tr[data-row-id] td.db-title-col', { has: page.locator('.db-title-link', { hasText: exact }) }).first();
  await cell.hover({ position: { x: 12, y: 10 } });
  await cell.getByRole('button', { name: `Open ${title}`, exact: true }).click();
}

// Always build and start our own loopback server with disposable data. There is
// intentionally no URL or data-directory override pointing at an existing site.
//
// One harness for every browser test (#1388): build the binary, find a free
// port, start an instance on a throwaway data directory and stop it. The new
// editor's tests each carried a copy of this, so a change to how an instance
// starts reached some tests and not others.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

/** The environment without any NIGARI_ setting of the machine the tests run on. */
const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('NIGARI_')));

function buildBinary(temp) {
  const binary = join(temp, process.platform === 'win32' ? 'nigari.exe' : 'nigari');
  const build = spawnSync(process.env.GO_BINARY || 'go', ['build', '-o', binary, '.'], {
    cwd: root, encoding: 'utf8',
  });
  assert.equal(build.status, 0, build.stderr || String(build.error || 'Build failed'));
  return binary;
}

async function freePort() {
  const listener = createServer();
  listener.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const port = listener.address().port;
  await new Promise(resolve => listener.close(resolve));
  return port;
}

async function startServer(binary, data, port, extraEnv = {}) {
  const server = spawn(binary, [], {
    env: { ...cleanEnv(), NIGARI_DATA: data, NIGARI_ADDR: `127.0.0.1:${port}`, ...extraEnv },
    stdio: 'ignore',
  });
  await eventually(async () => {
    if (server.exitCode !== null) throw new Error('Test server exited before becoming ready');
    try { return (await fetch(`http://127.0.0.1:${port}/api/health`)).ok; } catch { return false; }
  });
  return server;
}

async function stopServer(server) {
  if (!server || server.exitCode !== null) return;
  const exited = once(server, 'exit');
  server.kill('SIGTERM');
  const timer = setTimeout(() => server.kill('SIGKILL'), 2000);
  await exited;
  clearTimeout(timer);
}

const launchBrowser = () => chromium.launch({
  headless: true,
  ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}),
});

export async function withFixture(test) {
  const temp = await mkdtemp(join(tmpdir(), 'nigari-browser-test-'));
  let server;
  let browser;
  try {
    const binary = buildBinary(temp);
    const port = await freePort();
    server = await startServer(binary, join(temp, 'data'), port);
    const base = `http://127.0.0.1:${port}`;
    browser = await launchBrowser();
    // The language is pinned: the interface follows the browser's, and these
    // tests find buttons by their English names. On a German machine they
    // looked for "Properties" in an interface that said "Eigenschaften".
    const context = await browser.newContext({ viewport: { width: 1200, height: 900 }, locale: 'en-US' });
    async function api(method, path, data) {
      const response = await context.request.fetch(base + path, { method, data });
      assert(response.ok(), `${method} ${path}: HTTP ${response.status()}`);
      return response.json();
    }
    await api('POST', '/api/setup', {
      name: 'Browser Tester', email: 'browser@example.test', password: randomUUID(),
    });
    const workspace = (await api('GET', '/api/workspaces'))[0];
    const collection = await api('POST', '/api/pages', {
      title: 'Option editing test', type: 'collection', workspaceId: workspace.id,
    });
    const schema = ['select', 'multiselect'].map((type, index) => ({
      id: index === 0 ? 'status' : 'labels', name: index === 0 ? 'Status' : 'Labels', type,
      options: [
        { id: 'todo', name: 'To do', color: '#337ea9' },
        { id: 'done', name: 'Done', color: '#448361' },
        { id: 'third', name: 'Third', color: '#123456' },
      ],
    }));
    const path = `/api/collections/${collection.id}`;
    await api('PUT', path, { schema, views: [
      { id: 'table', name: 'Table', type: 'table', filters: [{ property: 'status', op: 'is', value: 'todo' }] },
      { id: 'board', name: 'Board', type: 'board', groupBy: 'status' },
    ] });
    const rows = [];
    for (const [title, props] of [
      ['First row', { status: 'todo', labels: ['todo', 'done'] }],
      ['Second row', { status: 'done', labels: ['done'] }],
    ]) rows.push(await api('POST', '/api/pages', { parentId: collection.id, title, props }));
    const page = await context.newPage();
    await page.goto(`${base}/p/${collection.id}`);
    // The properties dialog opens from the view's Settings menu (spec 012):
    // Settings, then Edit properties. It was a Properties button before.
    const open = async () => {
      await page.locator('.collection-toolbar').getByRole('button', { name: 'Settings', exact: true }).click();
      await page.getByRole('menuitem', { name: 'Edit properties', exact: true }).click();
      // The dialog opens once the menu has closed (ui/Menu opensDialog).
      await page.getByRole('heading', { name: 'Collection properties' }).waitFor();
    };
    const chip = (index, name) => page.locator('.schema-options').nth(index)
      .getByRole('button', { name, exact: true });
    const field = page.getByRole('textbox', { name: 'Option name' });
    const read = () => api('GET', path);
    const assertRows = async () => {
      for (const row of rows) assert.deepEqual((await api('GET', `/api/pages/${row.id}`)).props, row.props);
    };
    // One fixture for every test here: the collection ones use its helpers,
    // the callout one only needs the API and a workspace to write into.
    await test({ page, context, api, base, workspace, path, open, chip, field, read, assertRows, schema });
  } finally {
    await browser?.close();
    await stopServer(server);
    await rm(temp, { recursive: true, force: true });
  }
}

/** The account withNextFixture sets the instance up with. */
export const nextOwner = { name: 'Ann Writer', email: 'ann@example.test', password: 'next-editor-test-1' };

/** Signs `who` in on the new frontend and waits for the home screen (spec
 *  034: a fresh browser has opened no page yet, so "/" stays there). */
export async function signIn(context, base, who) {
  const page = await context.newPage();
  await page.goto(base);
  await page.getByLabel('Email').fill(who.email);
  await page.getByLabel('Password').fill(who.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('heading', { name: 'Home' }).waitFor();
  return page;
}

// The new editor's instance (spec 033): set up with nextOwner by the current
// frontend, stopped, converted with `nigari convert-blocks`, and started
// again with NIGARI_NEXT=1. Needs web-next/dist built (make build). The test
// gets the browser and the address and makes its own contexts: some need a
// phone, a second person or clipboard permissions. `before` runs on the same
// data while the current frontend still serves it, for a test that compares
// the two: after the conversion the current one refuses to start.
export async function withNextFixture(test, before) {
  const temp = await mkdtemp(join(tmpdir(), 'nigari-next-test-'));
  const data = join(temp, 'data');
  let server;
  let browser;
  try {
    const binary = buildBinary(temp);
    const port = await freePort();
    const base = `http://127.0.0.1:${port}`;
    server = await startServer(binary, data, port);
    const setup = await fetch(`${base}/api/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: base },
      body: JSON.stringify(nextOwner),
    });
    assert(setup.ok, `setup: HTTP ${setup.status}`);
    browser = await launchBrowser();
    if (before) {
      const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'en-US' });
      const login = await context.request.post(`${base}/api/login`, { data: { email: nextOwner.email, password: nextOwner.password } });
      assert(login.ok(), `login: HTTP ${login.status()}`);
      await before({ context, base });
      await context.close();
    }
    await stopServer(server);
    const convert = spawnSync(binary, ['convert-blocks'], { env: { ...cleanEnv(), NIGARI_DATA: data }, encoding: 'utf8' });
    assert.equal(convert.status, 0, convert.stderr || convert.stdout);
    server = await startServer(binary, data, port, { NIGARI_NEXT: '1' });
    await test({ browser, base, owner: nextOwner });
  } finally {
    await browser?.close();
    await stopServer(server);
    await rm(temp, { recursive: true, force: true });
  }
}
