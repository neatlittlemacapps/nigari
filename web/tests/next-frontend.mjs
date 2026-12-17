import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHmac } from 'node:crypto';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import { eventually } from './fixture.mjs';

// Spec 031: a second frontend (web-next/) is served only with NIGARI_NEXT=1.
// US1: it signs in, shows the account and the release, and signs out.
// FR-006: a browser that ran the current frontend on the same address, with
// its service worker installed, gets the new one after one normal reload,
// and the current one again after one reload once the setting is off.
//
// Spec 032: the shell is drawn from web-next's design system. Its controls
// are the token heights (32 px, not the browser's 21), the saved theme
// applies, axe finds nothing in either theme, and a refused sign-in marks the
// fields it is about, with the message as their description.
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

// A current TOTP code (RFC 6238: SHA-1, 30 s, 6 digits, base32 secret), as an
// authenticator app would show it, for the second-factor sign-in.
function totp(secret) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const ch of secret.replace(/=+$/, '').toUpperCase()) bits += alphabet.indexOf(ch).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const mac = createHmac('sha1', key).update(counter).digest();
  const at = mac[mac.length - 1] & 0xf;
  return String((mac.readUInt32BE(at) & 0x7fffffff) % 1000000).padStart(6, '0');
}

// What a screen reader is told about a field: invalid or not, and the text
// of every element its aria-describedby names.
async function described(locator) {
  return locator.evaluate((el) => ({
    invalid: el.getAttribute('aria-invalid') === 'true',
    text: (el.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean).map((id) => document.getElementById(id)?.textContent ?? `(no #${id})`).join(' | '),
  }));
}

async function heights(page) {
  return page.evaluate(() => [...document.querySelectorAll('input, button')].map((el) => Math.round(el.getBoundingClientRect().height)));
}

async function noAxeViolations(page, where) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  assert.deepEqual(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`), [], `axe, ${where}`);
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
  // The new worker reloads every page it takes over, once it has removed
  // itself, and that comes a moment after this reload, not during it: the
  // browser installs the worker only after checking for it. Acting before
  // that second load lost the page under the test's next step ("Execution
  // context was destroyed", #1391), so the test counts the loads and goes on
  // after the worker's.
  let loads = 0;
  const counted = frame => { if (frame === page.mainFrame()) loads++; };
  page.on('framenavigated', counted);
  await page.reload();
  await eventually(async () => (await page.evaluate(() => navigator.serviceWorker.getRegistrations().then(r => r.length))) === 0);
  await eventually(async () => loads >= 2);
  page.off('framenavigated', counted);
  await page.waitForLoadState('load');
  // The reload keeps the address the current frontend was on, the welcome
  // page, and since spec 033 (e322078) the new frontend opens a page there:
  // on an instance not converted, its screen says what to run instead of
  // opening an editor. Beside it, signed in, is the sidebar (spec 034). This waited
  // for "New version", the heading of spec 031's signed-in screen, which only
  // the sign-in and not-set-up screens carry now: the switch worked, and the
  // test timed out looking for the old screen (#1391).
  await page.getByText('This page is stored for the current editor. Stop nigari, run nigari convert-blocks, then start it again to open pages here.').waitFor();
  await signedIn(page);
  // Who is signed in and the release, since spec 034 the head of the
  // person's menu in the sidebar (the page list's foot is gone).
  await page.getByRole('navigation', { name: 'Sidebar' }).getByRole('button', { name: 'Next Tester', exact: true }).click();
  await page.getByText(/^Signed in as Next Tester · Version \S+$/).waitFor();
  await page.keyboard.press('Escape');

  // Sign out, a wrong password, then signing in again.
  await signOut(page);
  const emailField = page.getByLabel('Email');
  await emailField.waitFor();
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('type')), 'email', 'focus starts on the email field');
  // The token heights, at a desktop and a phone width (spec 032, SC-001).
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    assert.deepEqual(await heights(page), [32, 32, 32], `email, password and Sign in are control.height tall at ${width}px`);
  }
  // Sign in is the high-emphasis button: filled with the pill role, not
  // transparent. A base class once outranked every fill in the stylesheet and
  // each button drew as bare text (ux-ui-audit, spec 032).
  const fill = await page.getByRole('button', { name: 'Sign in' }).evaluate((el) => {
    const probe = document.createElement('i');
    probe.style.color = 'var(--color-pill-default)';
    document.body.append(probe);
    const want = getComputedStyle(probe).color;
    probe.remove();
    return { got: getComputedStyle(el).backgroundColor, want };
  });
  assert.equal(fill.got, fill.want, 'Sign in is not filled with the pill colour');
  await page.setViewportSize({ width: 1200, height: 900 });
  await noAxeViolations(page, 'sign-in, light');

  await emailField.fill(email);
  const passwordField = page.getByLabel('Password');
  await passwordField.fill('not the password');
  await page.keyboard.press('Enter');
  // A wrong password is about both fields, said once, under the password
  // (research R5): each field is invalid and described by that message.
  const wrong = 'Wrong email or wrong password.';
  await page.getByText(wrong).waitFor();
  assert.deepEqual(await described(passwordField), { invalid: true, text: wrong }, 'the password field carries the message');
  assert.deepEqual(await described(emailField), { invalid: true, text: wrong }, 'the email field points at the same message');
  await noAxeViolations(page, 'a refused sign-in');
  // Typing again takes the mark away.
  await passwordField.fill(password);
  assert.deepEqual(await described(passwordField), { invalid: false, text: '' }, 'typing clears the password field');
  assert.deepEqual(await described(emailField), { invalid: false, text: '' }, 'typing clears the email field');
  await page.keyboard.press('Enter');
  await signedIn(page);
  await noAxeViolations(page, 'signed in, light');

  // A second factor: the code field appears, takes focus and carries the
  // prompt; a wrong code marks it; the right one signs in.
  const setup2fa = await (await context.request.post(`${base}/api/2fa/setup`)).json();
  const enabled = await context.request.post(`${base}/api/2fa/enable`, { data: { code: totp(setup2fa.secret) } });
  assert(enabled.ok(), `2fa enable: HTTP ${enabled.status()}`);
  await signOut(page);
  await emailField.fill(email);
  await passwordField.fill(password);
  await page.keyboard.press('Enter');
  const codeField = page.getByLabel('2FA code (6 digits)');
  await codeField.waitFor();
  await eventually(async () => (await page.evaluate(() => document.activeElement?.getAttribute('name'))) === 'code');
  assert.deepEqual(await described(codeField), { invalid: true, text: 'Please enter the 6-digit code from your authenticator app.' }, 'the prompt is tied to the code field');
  assert.equal((await described(passwordField)).invalid, false, 'the password is not marked when the code is asked for');
  await codeField.fill('000000');
  await page.keyboard.press('Enter');
  await page.getByText('Wrong code. Try again.').waitFor();
  assert.deepEqual(await described(codeField), { invalid: true, text: 'Wrong code. Try again.' }, 'a wrong code marks the code field');
  // Typing in another field leaves the code's mark: it is about the code (R5).
  // (A different value: React sees no change in the same one.)
  await emailField.fill(email + 'x');
  assert.equal((await described(codeField)).invalid, true, 'typing in the email took the mark off the code field');
  await emailField.fill(email);
  await codeField.fill(totp(setup2fa.secret));
  await page.keyboard.press('Enter');
  await signedIn(page);

  // The theme chosen in the current frontend on this browser applies (R3):
  // the page is drawn on the dark surface role, and axe passes there too.
  const darkSurface = await page.evaluate(() => {
    document.documentElement.dataset.theme = 'dark';
    const v = getComputedStyle(document.documentElement).getPropertyValue('--color-surface-default').trim();
    delete document.documentElement.dataset.theme;
    return v;
  });
  await page.evaluate(() => localStorage.setItem('nigari-theme', 'dark'));
  await page.reload();
  await signedIn(page);
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark', 'the saved theme is applied');
  const probe = await page.evaluate((colour) => {
    const el = document.createElement('div');
    el.style.color = colour;
    document.body.append(el);
    const want = getComputedStyle(el).color;
    el.remove();
    return { want, got: getComputedStyle(document.body).backgroundColor };
  }, darkSurface);
  assert.equal(probe.got, probe.want, 'the body is on the dark surface');
  await noAxeViolations(page, 'signed in, dark');
  await signOut(page);
  await emailField.waitFor();
  await noAxeViolations(page, 'sign-in, dark');
  await emailField.fill(email);
  await passwordField.fill(password);
  await page.keyboard.press('Enter');
  await codeField.fill(totp(setup2fa.secret));
  await page.keyboard.press('Enter');
  await signedIn(page);

  // A server route still answers whichever frontend is served.
  const me = await context.request.get(`${base}/api/me`);
  assert.equal((await me.json()).authenticated, true);

  // The setting off again: one reload brings the current frontend back.
  await stop(server);
  server = await start(binary, port, false);
  await page.reload();
  await eventually(async () => (await page.evaluate(() => navigator.serviceWorker.getRegistrations().then(r => r.length))) === 1);
  assert.equal(await page.getByRole('navigation', { name: 'Sidebar' }).count(), 0, 'the new frontend is gone without the setting');
  console.log('next-frontend: served by the setting, sign-in and sign-out, worker handover both ways; token heights, field errors, second factor, saved theme, axe in both themes');
} finally {
  await browser?.close();
  await stop(server);
  await rm(temp, { recursive: true, force: true });
}

// Signed in: the sidebar names the person at its foot (spec 034; the page
// list's "Signed in as" line is gone with the list).
async function signedIn(page) {
  await page.getByRole('navigation', { name: 'Sidebar' }).getByRole('button', { name: 'Next Tester', exact: true }).waitFor();
}

// Sign out is in the person's menu since spec 034.
async function signOut(page) {
  await page.getByRole('navigation', { name: 'Sidebar' }).getByRole('button', { name: 'Next Tester', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
}
