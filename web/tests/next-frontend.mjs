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

// Spec 031: a second frontend (web-next/) is served only with NIGARI_NEXT=1.
// US1: it signs in, shows the account and the release, and signs out.
// FR-006: a browser that ran the current frontend on the same address, with
// its service worker installed, gets the new one after one normal reload,
// and the current one again after one reload once the setting is off.
//
// Its own fixture, not withFixture: the same data directory and address are
// started three times, with and without the setting, and the browser keeps
// its service worker between them. Needs web-next/dist built (make build).

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const temp = await mkdtemp(join(tmpdir(), 'nigari-next-frontend-'));
const data = join(temp, 'data');
const email = 'next@example.test';
const password = 'next-frontend-test-1';
let server;
let browser;

async function freePort() {
  const listener = createServer();
  listener.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const port = listener.address().port;
  await new Promise(done => listener.close(done));
  return port;
}

async function start(binary, port, next) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('NIGARI_')));
  const proc = spawn(binary, [], {
    env: { ...env, NIGARI_DATA: data, NIGARI_ADDR: `127.0.0.1:${port}`, ...(next ? { NIGARI_NEXT: '1' } : {}) },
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

try {
  const binary = join(temp, process.platform === 'win32' ? 'nigari.exe' : 'nigari');
  const build = spawnSync(process.env.GO_BINARY || 'go', ['build', '-o', binary, '.'], { cwd: root, encoding: 'utf8' });
  assert.equal(build.status, 0, build.stderr || String(build.error || 'Build failed'));
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;

  // The current frontend first, so the browser installs its service worker.
  server = await start(binary, port, false);
  browser = await chromium.launch({
    headless: true,
    ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}),
  });
  const context = await browser.newContext({ viewport: { width: 1200, height: 900 }, locale: 'en-US' });
  const setup = await context.request.post(`${base}/api/setup`, { data: { name: 'Next Tester', email, password } });
  assert(setup.ok(), `setup: HTTP ${setup.status()}`);
  const page = await context.newPage();
  await page.goto(base);
  await page.evaluate(() => navigator.serviceWorker.ready);
  assert.equal(await page.evaluate(() => navigator.serviceWorker.getRegistrations().then(r => r.length)), 1, 'the current frontend installed its worker');

  // Same address, same data, the setting on: one normal reload shows the
  // new frontend, and its worker removes the current one.
  await stop(server);
  server = await start(binary, port, true);
  await page.reload();
  const heading = page.getByRole('heading', { name: 'New version', exact: true });
  await heading.waitFor();
  await page.getByText('Signed in as Next Tester').waitFor();
  await page.getByText(/^Version /).waitFor();
  await eventually(async () => (await page.evaluate(() => navigator.serviceWorker.getRegistrations().then(r => r.length))) === 0);

  // Sign out, a wrong password, then signing in again.
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  const emailField = page.getByLabel('Email');
  await emailField.waitFor();
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('type')), 'email', 'focus starts on the email field');
  await emailField.fill(email);
  await page.getByLabel('Password').fill('not the password');
  await page.keyboard.press('Enter');
  await page.getByRole('alert').filter({ hasText: 'Wrong email or wrong password.' }).waitFor();
  await page.getByLabel('Password').fill(password);
  await page.keyboard.press('Enter');
  await page.getByText('Signed in as Next Tester').waitFor();

  // A server route still answers whichever frontend is served.
  const me = await context.request.get(`${base}/api/me`);
  assert.equal((await me.json()).authenticated, true);

  // The setting off again: one reload brings the current frontend back.
  await stop(server);
  server = await start(binary, port, false);
  await page.reload();
  await eventually(async () => (await page.evaluate(() => navigator.serviceWorker.getRegistrations().then(r => r.length))) === 1);
  assert.equal(await heading.count(), 0, 'the new frontend is gone without the setting');
  console.log('next-frontend: served by the setting, sign-in and sign-out, worker handover both ways');
} finally {
  await browser?.close();
  await stop(server);
  await rm(temp, { recursive: true, force: true });
}
