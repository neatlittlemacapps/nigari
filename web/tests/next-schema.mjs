import assert from 'node:assert/strict';
import { join } from 'node:path';
import { eventually, signIn, withNextFixture } from './fixture.mjs';

// Changing the database itself (spec 035, slice 7, T039 to T044): a database
// made from the sidebar and inside a page, named as it opens. With
// NIGARI_SHOTS=<folder> it also takes the pictures for the review.

await withNextFixture(async ({ browser, base, owner }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: 'en-US', deviceScaleFactor: process.env.NIGARI_SHOTS ? 2 : 1 });
  const page = await signIn(context, base, owner);
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const api = async (method, path, data) => {
    const r = await context.request.fetch(base + path, { method, data });
    assert(r.ok(), `${method} ${path}: HTTP ${r.status()} ${await r.text()}`);
    return r.json();
  };
  const shot = (p, name) => process.env.NIGARI_SHOTS && p.screenshot({ path: join(process.env.NIGARI_SHOTS, `${name}.png`) });
  const pages = () => api('GET', '/api/pages');
  const named = async (title) => (await pages()).find((p) => p.title === title);
  const open = (p) => new URL(p.url()).pathname.replace('/p/', '');

  // ---- New database (T042, FR-017) ----
  const nav = page.getByRole('navigation', { name: 'Sidebar' });
  await nav.getByRole('button', { name: 'New database' }).click();
  await nav.getByRole('textbox', { name: 'Title' }).waitFor();
  await page.keyboard.type('Errands');
  await shot(page, 'new-database');
  await page.keyboard.press('Enter');
  await eventually(async () => (await named('Errands'))?.type === 'collection');
  const errands = await named('Errands');
  assert.equal(open(page), errands.id, 'the new database is on screen');
  await page.getByRole('heading', { level: 1, name: 'Errands' }).waitFor();

  // Inside a page, from its menu; a database is offered neither inside itself.
  const ws = (await api('GET', '/api/workspaces'))[0];
  const plans = await api('POST', '/api/pages', { workspaceId: ws.id, title: 'Plans', parentId: null });
  await page.reload();
  await nav.getByRole('treeitem', { name: 'Errands' }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Rename' }).waitFor();
  assert.equal(await page.getByRole('menuitem', { name: 'New database inside' }).count(), 0);
  await page.keyboard.press('Escape');
  await nav.getByRole('treeitem', { name: 'Plans' }).click({ button: 'right' });
  await shot(page, 'page-menu');
  await page.getByRole('menuitem', { name: 'New database inside' }).click();
  await nav.getByRole('textbox', { name: 'Title' }).waitFor();
  await page.keyboard.type('Steps');
  await page.keyboard.press('Enter');
  await eventually(async () => (await named('Steps'))?.parentId === plans.id);

  // A phone's drawer closes on it, so the heading is the field.
  const pocket = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'en-US', deviceScaleFactor: process.env.NIGARI_SHOTS ? 2 : 1 });
  const phone = await signIn(pocket, base, owner);
  phone.setDefaultTimeout(10000);
  phone.on('pageerror', (e) => errors.push(e.message));
  await phone.getByRole('button', { name: 'Open sidebar' }).tap();
  await phone.getByRole('button', { name: 'New database' }).tap();
  const field = phone.getByRole('banner').getByRole('textbox', { name: 'Title' });
  await field.waitFor();
  await eventually(() => field.evaluate((el) => el === document.activeElement));
  await phone.keyboard.type('Pocket list');
  await shot(phone, 'phone-new-database');
  await phone.keyboard.press('Enter');
  await phone.getByRole('heading', { level: 1, name: 'Pocket list' }).waitFor();
  assert.equal(await phone.getByRole('banner').getByRole('textbox').count(), 0);

  assert.deepEqual(errors, []);
  console.log('Schema: a database is made at the top, inside a page and on a phone, and named as it opens.');
});
