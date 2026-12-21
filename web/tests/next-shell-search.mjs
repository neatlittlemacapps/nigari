// The new frontend's search box (spec 034, slice 4: T031, T033). Ctrl+K from
// inside the page's text opens it on the pages opened last; typing finds
// pages by their text across the person's workspaces, each row naming its
// workspace; ↓ and Enter open one; a text that matches nothing says so;
// Escape gives focus back to where it was; letters typed straight after the
// shortcut are the query's, not the page's. Ctrl+K is the key that types k
// (not the key in K's place on another layout), stacks no box over the
// trash; a failed search and a box whose code did not load say so. The sidebar's Search opens it
// too, and on a phone from the drawer, with rows a finger can hit. The user
// menu (US6): dark survives a reload, a language shows the interface in it
// and keeps the account's other preferences, Sign out lands on the sign-in;
// its choices are read out as radios (#1469).
//
//   node next-shell-search.mjs   (needs web-next/dist: cd web-next && npm run build)

import assert from 'node:assert/strict';
import AxeBuilder from '@axe-core/playwright';
import { withNextFixture, eventually, signIn } from './fixture.mjs';

const para = (id, text) => ({ type: 'p', id, children: [{ text }] });

await withNextFixture(async ({ browser, base, owner }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await signIn(context, base, owner);
  const api = context.request;
  const ws = (await (await api.get(`${base}/api/workspaces`)).json())[0];
  const second = await (await api.post(`${base}/api/workspaces`, { data: { name: 'Second space' } })).json();
  const make = async (title, text, workspaceId = ws.id) => {
    const res = await api.post(`${base}/api/pages`, { data: { workspaceId, title } });
    assert(res.ok(), `create ${title}: HTTP ${res.status()}`);
    const made = await res.json();
    const put = await api.patch(`${base}/api/pages/${made.id}`, { data: { content: { format: 'plate', blocks: [para('b1', text)] } } });
    assert(put.ok(), `write ${title}: HTTP ${put.status()}`);
    return made;
  };
  await make('Orchard notes', 'The quarterly harvest figures are in.');
  await make('Barn ledger', 'Hay bales counted before the harvest.');
  await make('Untouched', 'Nothing about fruit here.');
  await make('Far meadow', 'A pasture in the other space.', second.id);
  // Searchable as soon as the server has indexed the text.
  await eventually(async () => (await (await api.get(`${base}/api/search?q=harvest`)).json()).length === 2);

  const nav = page.getByRole('navigation', { name: 'Sidebar' });
  const item = (name) => nav.getByRole('treeitem', { name, exact: true });
  const dialog = page.getByRole('dialog', { name: 'Search' });
  const field = dialog.getByRole('combobox', { name: 'Search' });
  const options = dialog.getByRole('option');
  const titles = async () => (await options.allInnerTexts()).map((s) => s.split('\n')[0].trim());
  const editor = page.getByLabel('Page text', { exact: true });
  const heading = (name) => page.getByRole('heading', { name, level: 1 });

  // Opened in this order, so the box lists Barn ledger first.
  await item('Orchard notes').click();
  await heading('Orchard notes').waitFor();
  await item('Barn ledger').click();
  await heading('Barn ledger').waitFor();

  // --- Ctrl+K mid-sentence: the box opens on the pages opened last, newest
  // first, each with its workspace.
  await editor.getByText('Hay bales counted').click();
  await page.keyboard.press('Control+k');
  await field.waitFor();
  assert(await field.evaluate((el) => el === document.activeElement), 'the field has the focus');
  assert.equal(await field.inputValue(), '');
  await dialog.getByText('Recently opened').waitFor();
  assert.deepEqual(await titles(), ['Barn ledger', 'Orchard notes'], 'recently opened, newest first');
  assert((await options.first().innerText()).includes(ws.name), 'a recent row names its workspace');

  // --- Typing finds pages by their text; ↓ then Enter opens the second.
  await page.keyboard.type('harvest');
  await eventually(async () => (await titles()).length === 2);
  const found = await titles();
  assert.deepEqual([...found].sort(), ['Barn ledger', 'Orchard notes'], 'the two pages whose text says harvest');
  assert.match(await options.first().innerText(), /harvest/, 'a result shows the passage that matched');
  assert.equal(await options.first().getAttribute('aria-selected'), 'true', 'the first result is active');
  await page.keyboard.press('ArrowDown');
  assert.equal(await options.nth(1).getAttribute('aria-selected'), 'true', '↓ moves to the next result');
  await page.keyboard.press('Enter');
  await heading(found[1]).waitFor();
  await dialog.waitFor({ state: 'hidden' });

  // --- Text that matches nothing says so, after the answer comes.
  await nav.getByRole('button', { name: /^Search/ }).click();
  await field.waitFor();
  assert.equal(await field.inputValue(), '', 'each opening starts empty');
  await page.keyboard.type('zzqxv');
  await dialog.getByText('No results').waitFor();
  assert.equal(await options.count(), 0);
  // With no list, the field names none (it named a missing one: axe's
  // aria-valid-attr-value, ux-ui-audit).
  const { violations } = await new AxeBuilder({ page }).include('[role="dialog"]').analyze();
  assert.deepEqual(violations.map((v) => v.id), [], 'axe on the box with no results');
  // Escape closes it and focus goes back to the button that opened it.
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert.match(await page.evaluate(() => document.activeElement?.textContent ?? ''), /^Search/, 'focus is back on Search');

  // --- From the page's text, Escape gives the text its focus back, and the
  // shortcut pressed again closes the box.
  await editor.click();
  await page.keyboard.press('Control+k');
  await field.waitFor();
  await page.keyboard.press('Control+k');
  await dialog.waitFor({ state: 'hidden' });
  await page.keyboard.press('Control+k');
  await field.waitFor();
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Page text', 'Escape gives the text its focus back');

  // --- Across workspaces: a page of the other space, named with it, opens
  // and takes the sidebar along. Typed straight after the shortcut, before
  // the field has the focus: every letter is the query's, none the page's
  // (the first letter used to land in the text, and "asture" was searched).
  // After a reload the box is not loaded yet; its chunk is held back a
  // moment, so every letter is typed before the box is there at all.
  await page.route(/\/assets\/Search-[^/]*\.js$/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 400));
    await route.continue();
  });
  await page.reload();
  await item('Barn ledger').click();
  await heading('Barn ledger').waitFor();
  await editor.getByText('Hay bales counted').click();
  const before = await editor.innerText();
  await page.keyboard.press('Control+k');
  // A slip and Backspace while held: taken off the query, not off the page.
  await page.keyboard.type('pastx');
  await page.keyboard.press('Backspace');
  await page.keyboard.type('ure');
  await eventually(async () => (await titles()).includes('Far meadow'));
  assert.equal(await field.inputValue(), 'pasture', 'the whole word is the query');
  assert.equal(await editor.innerText(), before, 'no letter went into the page');
  assert.match(await options.first().innerText(), /Second space/, 'the result names its workspace');
  await page.keyboard.press('Enter');
  await heading('Far meadow').waitFor();
  await item('Far meadow').waitFor();

  // --- The key in K's place on a layout that types another Latin letter
  // there is that letter's chord (Colemak's Ctrl+E is inline code); where it
  // types no Latin letter (Cyrillic), it is still search.
  const chord = (key) => page.evaluate((k) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: 'KeyK', ctrlKey: true, bubbles: true })), key);
  await chord('e');
  await page.waitForTimeout(300);
  assert.equal(await dialog.count(), 0, 'Colemak’s Ctrl+E does not open search');
  await chord('л');
  await field.waitFor();
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });

  // --- Over the trash, Ctrl+K stacks no second box.
  await nav.getByRole('button', { name: 'Trash' }).click();
  const trash = page.getByRole('dialog', { name: 'Trash' });
  await trash.waitFor();
  await page.keyboard.press('Control+k');
  await page.waitForTimeout(300);
  assert.equal(await dialog.count(), 0, 'no search box over the trash');
  await page.keyboard.press('Escape');
  await trash.waitFor({ state: 'hidden' });

  // --- A search the server fails is not "No results".
  await page.route(/\/api\/search\?/, (route) => route.fulfill({ status: 500, body: '{"error":"boom"}', contentType: 'application/json' }));
  await page.keyboard.press('Control+k');
  await field.waitFor();
  await page.keyboard.type('harvest');
  await dialog.getByText('The search failed. Try again.').waitFor();
  assert.equal(await dialog.getByText('No results').count(), 0);
  await page.keyboard.press('Escape');
  await page.unroute(/\/api\/search\?/);

  // --- A box whose code does not arrive (offline, or a tab open over a
  // release) says so and leaves the app working.
  const lost = await context.newPage();
  await lost.route(/\/assets\/Search-[^/]*\.js$/, (route) => route.abort());
  await lost.goto(page.url());
  await lost.getByLabel('Page text', { exact: true }).waitFor();
  await lost.keyboard.press('Control+k');
  await lost.getByRole('alert').getByText('Search could not be loaded. Reload the page and try again.').waitFor();
  // Still the app: the page and its sidebar are there, and keys type again.
  await lost.getByRole('heading', { name: 'Far meadow', level: 1 }).waitFor();
  await lost.getByRole('navigation', { name: 'Sidebar' }).getByRole('treeitem', { name: 'Far meadow', exact: true }).waitFor();
  const lostText = lost.getByLabel('Page text', { exact: true });
  await lostText.getByText('A pasture').click();
  await lost.keyboard.press('End');
  await lost.keyboard.type(' Typed.');
  await eventually(async () => (await lostText.innerText()).includes('other space. Typed.'));
  await lost.close();

  // --- A phone: Search in the drawer closes it and opens the box, with rows
  // a finger can hit (44 px).
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, storageState: await context.storageState() });
  const small = await phone.newPage();
  await small.goto(`${base}/`);
  await small.getByRole('button', { name: 'Open sidebar' }).click();
  await small.getByRole('navigation', { name: 'Sidebar' }).getByRole('button', { name: /^Search/ }).click();
  const smallDialog = small.getByRole('dialog', { name: 'Search' });
  await smallDialog.getByRole('combobox', { name: 'Search' }).waitFor();
  assert.equal(await small.getByRole('dialog', { name: 'Sidebar' }).count(), 0, 'the drawer closed');
  const first = smallDialog.getByRole('option').first();
  await first.waitFor();
  const box = await first.boundingBox();
  assert(box.height >= 44, `a phone's result row is ${box.height} px high`);

  // --- The user menu on a phone (US6): a sheet; the theme's choices are
  // read out as radios, the current one ticked (#1469), and a choice applies
  // at once.
  await small.keyboard.press('Escape');
  await smallDialog.waitFor({ state: 'hidden' });
  await small.getByRole('button', { name: 'Open sidebar' }).click();
  await small.getByRole('navigation', { name: 'Sidebar' }).getByRole('button', { name: owner.name, exact: true }).click();
  const sheet = small.getByRole('dialog', { name: 'Account' });
  await sheet.getByRole('menuitem', { name: 'Appearance' }).click();
  const auto = sheet.getByRole('menuitemradio', { name: 'Automatic (follows the system)' });
  assert.equal(await auto.getAttribute('aria-checked'), 'true', 'no choice yet: Automatic is the ticked one');
  const darkRow = await sheet.getByRole('menuitemradio', { name: 'Dark' }).boundingBox();
  assert(darkRow.height >= 44, `a phone's theme row is ${darkRow.height} px high`);
  await sheet.getByRole('menuitemradio', { name: 'Dark' }).click();
  await sheet.waitFor({ state: 'hidden' });
  assert.equal(await small.evaluate(() => document.documentElement.dataset.theme), 'dark');
  await phone.close();

  // --- The user menu on a desktop. Dark from the menu survives a reload,
  // under the key web/ reads ('nigari-theme'); Automatic takes it off again.
  const html = () => page.evaluate(() => ({ theme: document.documentElement.dataset.theme ?? null, kept: localStorage.getItem('nigari-theme'), lang: document.documentElement.lang }));
  const account = page.getByRole('menu', { name: 'Account' });
  const menuOf = async (name) => {
    await nav.getByRole('button', { name, exact: true }).click();
    await account.waitFor();
  };
  await page.goto(`${base}/`);
  await menuOf(owner.name);
  await account.getByRole('menuitem', { name: 'Appearance' }).click();
  await page.getByRole('menuitemradio', { name: 'Dark' }).click();
  await account.waitFor({ state: 'hidden' });
  assert.deepEqual(await html(), { theme: 'dark', kept: 'dark', lang: 'en' }, 'dark at once, and kept');
  await page.reload();
  await nav.waitFor();
  assert.equal((await html()).theme, 'dark', 'still dark after a reload');
  await menuOf(owner.name);
  await account.getByRole('menuitem', { name: 'Appearance' }).click();
  assert.equal(await page.getByRole('menuitemradio', { name: 'Dark' }).getAttribute('aria-checked'), 'true');
  await page.getByRole('menuitemradio', { name: 'Automatic (follows the system)' }).click();
  assert.deepEqual(await html(), { theme: null, kept: 'auto', lang: 'en' }, 'Automatic: the system decides');

  // --- A language: the interface is in it at once, and the account keeps
  // it, with the preferences the menu does not show left as they were (a
  // PUT replaces the whole set).
  const prefsOf = async () => (await (await api.get(`${base}/api/me`)).json()).prefs;
  const put = await api.put(`${base}/api/me/prefs`, { data: { ...(await prefsOf()), region: 'de-AT', clock: '24' } });
  assert(put.ok(), `prefs: HTTP ${put.status()}`);
  await menuOf(owner.name);
  await account.getByRole('menuitem', { name: 'Language' }).click();
  await page.getByRole('menuitemradio', { name: 'Deutsch' }).click();
  const navDe = page.getByRole('navigation', { name: 'Seitenleiste' });
  await navDe.waitFor();
  // Drawn anew in German, with focus back on the row the menu came from.
  const personDe = navDe.getByRole('button', { name: owner.name, exact: true });
  await eventually(() => personDe.evaluate((el) => el === document.activeElement));
  assert.equal((await html()).lang, 'de');
  const kept = await prefsOf();
  assert.equal(kept.language, 'de', 'the account keeps the language');
  assert.equal(kept.region, 'de-AT', 'the region is left as it was');
  assert.equal(kept.clock, '24', 'the clock is left as it was');
  // Back to Automatic, from the menu now in German.
  await navDe.getByRole('button', { name: owner.name, exact: true }).click();
  const konto = page.getByRole('menu', { name: 'Konto' });
  await konto.getByRole('menuitem', { name: 'Sprache' }).click();
  await page.getByRole('menuitemradio', { name: /^Automatisch/ }).click();
  await nav.waitFor();
  assert.equal((await prefsOf()).language, '', 'Automatic again');

  // --- Sign out lands on the sign-in.
  await menuOf(owner.name);
  await account.getByRole('menuitem', { name: 'Sign out' }).click();
  await page.getByLabel('Email').waitFor();
  assert.equal(await nav.count(), 0, 'no sidebar once signed out');
  await context.close();
});

console.log('next-shell-search: ok');
