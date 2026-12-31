import assert from 'node:assert/strict';
import { join } from 'node:path';
import { AxeBuilder } from '@axe-core/playwright';
import { eventually, signIn, withNextFixture } from './fixture.mjs';
import { seedDatabase } from './database-seed.mjs';

// The form of the new frontend (spec 036, slice 9, T046, T047, T049): a view
// made into a form, its heading typed in place, its fields chosen; filled in
// there, with every type of field; shared, filled in signed out on a phone, and
// the answer found as a row; a link copied again and one replaced; a revoked
// link; sends that fail and keep everything; files. A visitor is asked nothing
// and loads nothing but the form. With NIGARI_SHOTS=<folder> it also takes the
// pictures for the review.

const VIEWS = [
  { id: 'all', name: 'All', type: 'table' },
  { id: 'f', name: 'Sign-up', type: 'form' },
];
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const file = (name) => ({ name, mimeType: 'image/png', buffer: PNG });

await withNextFixture(async ({ browser, base, owner }) => {
  const scale = process.env.NIGARI_SHOTS ? 2 : 1;
  const wide = { viewport: { width: 1280, height: 1000 }, locale: 'en-US', timezoneId: 'Europe/Brussels' };
  const small = { viewport: { width: 390, height: 844 }, locale: 'en-US', timezoneId: 'Europe/Brussels', hasTouch: true, isMobile: true, deviceScaleFactor: scale };
  const context = await browser.newContext({ ...wide, deviceScaleFactor: scale, permissions: ['clipboard-read', 'clipboard-write'] });
  await (await signIn(context, base, owner)).close();
  const api = async (method, path, data) => {
    const r = await context.request.fetch(base + path, { method, data });
    assert(r.ok(), `${method} ${path}: HTTP ${r.status()} ${await r.text()}`);
    return r.json();
  };
  const me = (await api('GET', '/api/me')).user;
  const ws = (await api('GET', '/api/workspaces'))[0];
  const { tasks, schema } = await seedDatabase(api, { workspaceId: ws.id, person: me.id, views: VIEWS });

  const errors = [];
  const watch = (p) => {
    p.setDefaultTimeout(10000);
    p.on('pageerror', (e) => errors.push(e.message));
    return p;
  };
  const is = async (read, want, why) => {
    const same = async () => JSON.stringify(await read()) === JSON.stringify(want);
    await eventually(same).catch(async () => assert.deepEqual(await read(), want, why));
  };
  const axe = async (p, what) => {
    const { violations } = await new AxeBuilder({ page: p }).exclude('[data-base-ui-focus-guard]').analyze();
    assert.deepEqual(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes[0].target}`), [], `axe: ${what}`);
  };
  const shot = async (p, name, fullPage = false) => {
    if (!process.env.NIGARI_SHOTS) return;
    for (const colorScheme of ['dark', 'light']) {
      await p.emulateMedia({ colorScheme });
      await new Promise((r) => setTimeout(r, 400));
      await p.screenshot({ path: join(process.env.NIGARI_SHOTS, `${name}${colorScheme === 'dark' ? '-dark' : ''}.png`), fullPage });
    }
  };
  const small44 = (box) => box.locator('button, input:not([type="checkbox"]), select').evaluateAll((all) => all.map((el) => [el.getAttribute('aria-label') || el.textContent || el.name, el.getBoundingClientRect()]).filter(([, b]) => b.height && b.height < 43.9).map(([n, b]) => `${n} ${b.height}`));
  const fits = async (p, what) => assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), p.viewportSize().width, `${what}: wider than the screen`);
  const view = async (id = 'f') => (await api('GET', `/api/collections/${tasks.id}`)).views.find((v) => v.id === id);
  const keeps = (read, want, why) => is(async () => read(await view()) ?? null, want, why);
  const rowsNow = async () => (await api('GET', `/api/collections/${tasks.id}/rows?limit=100`)).rows;
  /** Without what is computed, which is nobody's answer. */
  const row = async (title) => {
    const { seen, twice, ...props } = (await rowsNow()).find((r) => r.title === title).props;
    return { props };
  };
  const field = (p, name) => p.getByLabel(name, { exact: true });
  const send = (p) => p.getByRole('button', { name: 'Submit', exact: true });

  // ---- In the database ----
  const page = watch(await context.newPage());
  const fetched = [];
  page.on('request', (r) => fetched.push(r.url()));
  const chunk = (name) => fetched.some((u) => u.includes(name));
  await page.goto(`${base}/p/${tasks.id}`);
  await page.locator('[data-row]').first().waitFor();
  assert(!chunk('FormView') && !chunk('AnswerForm') && !chunk('PublicForm'), 'a table loads the form’s code (SC-005)');
  const asked = () => fetched.filter((u) => u.includes(`/collections/${tasks.id}/rows`)).length;
  const before = asked();
  await page.getByRole('tab', { name: 'Sign-up' }).click();
  const form = page.getByRole('form', { name: 'Tasks', exact: true });
  await form.waitFor();
  assert(!chunk('PublicForm'), 'the database loads the public page');
  assert.equal(asked(), before, 'a form asks for rows');
  for (const name of ['Filter', 'Sort', 'New', 'Group']) assert.equal(await page.getByRole('button', { name, exact: true }).count(), 0, `a form offers ${name}`);
  const names = (box) => box.evaluate((el) => [...el.querySelectorAll('label, [role="group"][data-field] > span, [role="checkbox"]')].map((x) => (x.getAttribute('aria-label') ?? x.textContent).replace(' *', '')));
  await is(() => names(form), ['Title', 'Ready', 'Note', 'Hours', 'Kind', 'Tags', 'Step', 'Due', 'Who', 'Papers'], 'the fields, in the database’s order');

  // Its heading, for everyone.
  await form.getByRole('textbox', { name: 'Heading' }).fill('Tell us');
  await form.getByRole('textbox', { name: 'Description' }).fill('What should we do next?\nOne thing each.');
  await keeps((v) => [v.formTitle, v.formDesc], ['Tell us', 'What should we do next?\nOne thing each.']);
  const told = page.getByRole('form', { name: 'Tell us', exact: true });
  await told.waitFor();
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Description', 'saving took the focus');

  // Which fields: only what can be filled in, and the rest stays as it is.
  await api('PUT', `/api/collections/${tasks.id}`, { views: [VIEWS[0], { ...(await view()), hidden: ['twice'] }] });
  const menu = async (item) => {
    await page.getByRole('tab', { name: 'Sign-up' }).click();
    await page.getByRole('menuitem', { name: item }).click();
  };
  await menu(/^Properties/);
  const ticks = page.getByRole('menuitemcheckbox');
  await is(() => ticks.allInnerTexts().then((all) => all.map((x) => x.trim())), ['Ready', 'Note', 'Hours', 'Kind', 'Tags', 'Step', 'Due', 'Who', 'Papers']);
  await ticks.filter({ hasText: 'Who' }).click();
  await keeps((v) => v.hidden, ['twice', 'who']);
  await page.getByRole('menuitem', { name: 'Hide all' }).click();
  await keeps((v) => v.hidden.includes('twice') && v.hidden.length, 10);
  await page.getByRole('menuitem', { name: 'Show all' }).click();
  await keeps((v) => v.hidden, ['twice']);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await ticks.first().waitFor({ state: 'detached' });

  // Sent without a title: said, and the cursor is there.
  await send(told).click();
  await told.getByText('Fill in the title.').waitFor();
  assert.equal(await page.evaluate(() => document.activeElement?.name), '__title');
  assert.equal(await field(told, 'Title *').getAttribute('aria-invalid'), 'true');
  await axe(page, 'a form with an error');
  // Half a number reads as nothing: not sent without a word.
  await field(told, 'Title *').fill('Every field');
  await field(told, 'Hours').pressSequentially('1e');
  await send(told).click();
  await told.getByText('This is not complete. Finish it, or empty it.').waitFor();
  assert.equal(await page.evaluate(() => document.activeElement?.name), 'hours');

  // Every type of field; another tab in between loses nothing.
  await field(told, 'Hours').fill('2.5');
  await told.getByRole('checkbox', { name: 'Ready' }).click();
  await field(told, 'Note').fill('A note');
  await field(told, 'Kind').selectOption({ label: 'App' });
  await told.getByRole('button', { name: 'Website' }).click();
  await told.getByRole('button', { name: 'Print' }).click();
  await is(() => field(told, 'Step').locator('optgroup').evaluateAll((all) => all.map((g) => g.label)), ['To-do', 'In progress', 'Complete']);
  await field(told, 'Step').selectOption({ label: 'Doing' });
  await field(told, 'Due').fill('2031-05-06');
  await field(told, 'Who').fill('Somebody');
  await told.locator('input[type="file"]').setInputFiles([file('one.png'), file('two.png')]);
  await told.getByText('two.png').waitFor();
  await shot(page, 'form', true);
  await page.getByRole('tab', { name: 'All' }).click();
  await page.getByRole('tab', { name: 'Sign-up' }).click();
  await is(() => field(told, 'Note').inputValue(), 'A note', 'another tab lost what was typed');
  await send(told).click();
  await page.getByRole('heading', { name: 'Sent' }).waitFor();
  assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Sent', 'that it was sent is not read out');
  await shot(page, 'form-sent');
  const full = await row('Every field');
  assert.deepEqual({ ...full.props, files: full.props.files.map((f) => f.name) }, { check: true, note: 'A note', hours: 2.5, kind: 'app', tags: ['web', 'print'], step: 'doing', due: '2031-05-06', who: 'Somebody', files: ['one.png', 'two.png'] });
  await page.getByRole('button', { name: 'Send another answer' }).click();
  await is(() => page.evaluate(() => [document.activeElement?.name, document.activeElement?.value]), ['__title', '']);

  // ---- Shared ----
  const sharing = told.getByRole('group', { name: 'Sharing' });
  await sharing.getByRole('button', { name: 'Share publicly' }).click();
  await sharing.getByText('Public link copied.').waitFor();
  const url = await field(sharing, 'Public link').inputValue();
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+\/form\/[a-f0-9]{36}$/);
  await is(() => page.evaluate(() => navigator.clipboard.readText()), url, 'the new link was not copied');
  // Made here, it is copied as it is: nothing is asked and nothing replaced.
  await page.evaluate(() => navigator.clipboard.writeText('else'));
  await sharing.getByRole('button', { name: 'Copy link' }).click();
  await is(() => page.evaluate(() => navigator.clipboard.readText()), url);
  await shot(page, 'form-shared');

  // Left while it is on its way: not sent twice, and a refusal is said on the
  // other tab. What is typed meanwhile is in neither answer.
  const inTab = (name) => page.getByRole('tab', { name }).click();
  const holding = async (answer) => {
    let release;
    const until = new Promise((r) => (release = r));
    let times = 0;
    await page.route('**/api/pages', async (r) => {
      if (r.request().method() !== 'POST') return r.fallback();
      times++;
      await until;
      await answer(r);
    });
    return { release, sent: () => times };
  };
  await field(told, 'Title *').fill('A'.repeat(2001));
  await send(told).click();
  await told.getByText('This is too long: at most 2,000 characters.').waitFor();
  await field(told, 'Title *').fill('Slow');
  const refusal = await holding((r) => r.fulfill({ status: 500, json: { error: 'no room' } }));
  await field(told, 'Title *').press('Enter');
  await is(() => send(told).getAttribute('aria-disabled'), 'true');
  await field(told, 'Note').pressSequentially('too late');
  assert.equal(await field(told, 'Note').inputValue(), '', 'typed while it was on its way');
  await inTab('All');
  await inTab('Sign-up');
  await is(() => send(told).getAttribute('aria-disabled'), 'true', 'on coming back it can be sent twice');
  await inTab('All');
  refusal.release();
  await page.getByText('Tell us was not sent: no room').waitFor();
  assert.equal(refusal.sent(), 1);
  await page.unroute('**/api/pages');
  await inTab('Sign-up');
  await told.getByText('no room').waitFor();
  await send(told).click();
  await page.getByRole('heading', { name: 'Sent' }).waitFor();
  await page.getByRole('button', { name: 'Send another answer' }).click();
  // Its link is still known.
  assert.equal(await field(sharing, 'Public link').inputValue(), url, 'an answer sent took the link away');

  // ---- A visitor, on a phone ----
  const outside = await browser.newContext(small);
  const visitor = watch(await outside.newPage());
  const seen = [];
  visitor.on('request', (r) => seen.push(new URL(r.url())));
  await visitor.goto(url);
  const open = visitor.getByRole('form', { name: 'Tell us' });
  await open.waitFor();
  await visitor.getByRole('heading', { level: 1, name: 'Tell us' }).waitFor();
  await is(() => visitor.title(), 'Tell us');
  await is(() => names(open), ['Title', 'Ready', 'Note', 'Hours', 'Kind', 'Tags', 'Step', 'Due', 'Who', 'Papers']);
  await fits(visitor, 'the public form');
  assert.deepEqual(await small44(open), [], 'targets under 44px');
  await axe(visitor, 'the public form on a phone');
  await shot(visitor, 'public-phone', true);
  await field(open, 'Title *').fill('From outside');
  await field(open, 'Note').fill('Typed on a phone');
  await open.getByRole('button', { name: 'App' }).tap();
  await open.locator('input[type="file"]').setInputFiles(file('mine.png'));
  await open.getByText('mine.png').waitFor();
  assert.equal(await open.getByRole('link').count(), 0, 'a visitor is offered to open a file that is not theirs yet');

  // It cannot be sent: everything stays, turned over too.
  await outside.setOffline(true);
  await send(open).tap();
  await open.getByText('The form was not sent: the server could not be reached. What you filled in is still here.').waitFor();
  await shot(visitor, 'public-phone-failed', true);
  await visitor.setViewportSize({ width: 844, height: 390 });
  await visitor.setViewportSize({ width: 390, height: 844 });
  await is(() => field(open, 'Note').inputValue(), 'Typed on a phone');
  await outside.setOffline(false);
  await visitor.route('**/submit', (r) => r.fulfill({ status: 429, json: { error: 'too many' } }), { times: 1 });
  await send(open).tap();
  await open.getByText('Too many answers were sent from here. Wait a minute, then try again. What you filled in is still here.').waitFor();
  await is(() => field(open, 'Title *').inputValue(), 'From outside');
  await send(open).tap();
  await visitor.getByRole('heading', { level: 1, name: 'Thank you!' }).waitFor();
  await shot(visitor, 'public-phone-sent');
  const theirs = await row('From outside');
  assert.deepEqual({ ...theirs.props, files: theirs.props.files.map((f) => f.name) }, { note: 'Typed on a phone', tags: ['app'], step: 'todo', files: ['mine.png'] }, 'the answer, and the step every new row starts with');
  const token = url.split('/').pop();
  assert.deepEqual([...new Set(seen.filter((u) => u.pathname.startsWith('/api/')).map((u) => u.pathname))].sort(), [`/api/public/form/${token}`, `/api/public/form/${token}/submit`, `/api/public/form/${token}/upload`], 'a visitor’s page asks for more than the form');
  assert(seen.every((u) => u.origin === base), 'a visitor’s page asks another server');
  for (const name of ['App-', 'FormView', 'DatabaseScreen', 'useDatabaseTable']) assert(!seen.some((u) => u.pathname.includes(name)), `a visitor loads ${name}`);

  // ---- Signed out, wide ----
  const desk = await browser.newContext({ ...wide, deviceScaleFactor: scale });
  const reading = watch(await desk.newPage());
  await reading.goto(url);
  await reading.getByRole('form', { name: 'Tell us' }).waitFor();
  await axe(reading, 'the public form');
  await shot(reading, 'public');
  // Not theirs to load while the server is away: said, with a way back.
  await reading.route('**/api/public/form/*', (r) => r.abort(), { times: 1 });
  await reading.reload();
  await reading.getByText('The form could not be loaded.').waitFor();
  await reading.getByRole('button', { name: 'Try again' }).click();
  const theirForm = reading.getByRole('form', { name: 'Tell us' });
  await theirForm.waitFor();

  // ---- A link nobody here knows any more: replaced, once that is said ----
  // The view last open is the one that opens.
  await page.reload();
  await sharing.getByText('Public: anyone with the link can fill it in.').waitFor();
  await sharing.getByRole('button', { name: 'Copy link' }).click();
  const question = page.getByRole('alertdialog', { name: 'Replace the public link?' });
  await question.waitFor();
  await shot(page, 'form-replace');
  await question.getByRole('button', { name: 'Cancel' }).click();
  await question.waitFor({ state: 'detached' });
  assert((await context.request.get(`${base}/api/public/form/${token}`)).ok(), 'Cancel ended the old link');
  await sharing.getByRole('button', { name: 'Copy link' }).click();
  await question.getByRole('button', { name: 'Make a new link' }).click();
  await field(sharing, 'Public link').waitFor();
  const second = await field(sharing, 'Public link').inputValue();
  assert.notEqual(second, url);
  assert.equal((await context.request.get(`${base}/api/public/form/${token}`)).status(), 404);
  // Somebody was filling in the old one.
  await field(theirForm, 'Title *').fill('Too late');
  await send(theirForm).click();
  await theirForm.getByText('The form was not sent: this link has been switched off. What you filled in is still here.').waitFor();
  await is(() => field(theirForm, 'Title *').inputValue(), 'Too late');

  // ---- The only form becomes something else: the link would end ----
  await menu(/^Layout/);
  await page.getByRole('menuitemradio', { name: 'Table' }).click();
  const change = page.getByRole('alertdialog', { name: 'Change the layout?' });
  await change.getByRole('button', { name: 'Cancel' }).click();
  await change.waitFor({ state: 'detached' });
  assert.equal((await view()).type, 'form');
  await menu('Remove view');
  const removal = page.getByRole('alertdialog');
  await removal.getByText('The public form link stops working').waitFor();
  await removal.getByRole('button', { name: 'Cancel' }).click();
  await removal.waitFor({ state: 'detached' });

  // ---- A second form: which one the link opens ----
  await page.getByRole('button', { name: 'New view' }).click();
  await page.getByRole('menuitem', { name: 'Form', exact: true }).click();
  await page.getByText('The link opens the first form, “Sign-up”.').waitFor();
  await page.getByRole('tab', { name: 'Sign-up' }).click();

  // ---- Whether it is shared cannot be asked: said, not taken for "no" ----
  await page.route('**/form-share', (r) => r.fulfill({ status: 500, json: { error: 'try later' } }), { times: 1 });
  await page.reload();
  await sharing.getByText('try later').waitFor();
  assert.equal(await sharing.getByRole('button', { name: 'Share publicly' }).count(), 0, 'sharing again would end a link that lives');
  await sharing.getByRole('button', { name: 'Try again' }).click();

  // ---- Revoked ----
  await sharing.getByRole('button', { name: 'Revoke' }).click();
  await sharing.getByRole('button', { name: 'Share publicly' }).waitFor();
  await is(() => page.evaluate(() => document.activeElement?.textContent), 'Share publicly', 'the focus went with the button');
  await reading.goto(second);
  await reading.getByRole('heading', { level: 1, name: 'Form not found' }).waitFor();
  await is(() => reading.title(), 'Form not found');
  await axe(reading, 'a form that is not there');
  await shot(reading, 'public-gone');
  await desk.close();
  await outside.close();
  // Shared by somebody else meanwhile: theirs does not end without a word.
  await api('POST', `/api/collections/${tasks.id}/form-share`);
  await sharing.getByRole('button', { name: 'Share publicly' }).click();
  await question.waitFor();
  await question.getByRole('button', { name: 'Cancel' }).click();
  await sharing.getByRole('button', { name: 'Revoke' }).waitFor();

  // ---- In the visitor's language ----
  const abroad = await browser.newContext({ ...small, locale: 'nl-BE' });
  const dutch = watch(await abroad.newPage());
  const { url: third } = await api('POST', `/api/collections/${tasks.id}/form-share`);
  await dutch.goto(third);
  await dutch.getByRole('button', { name: 'Verzenden' }).waitFor();
  await abroad.close();

  // ---- For the owner on a phone, and for a reader ----
  const phones = await browser.newContext({ ...small, storageState: await context.storageState() });
  const hand = watch(await phones.newPage());
  await hand.goto(`${base}/p/${tasks.id}`);
  await hand.getByRole('button', { name: /^View: / }).tap();
  await hand.getByRole('menuitemradio', { name: 'Sign-up' }).tap();
  const held = hand.getByRole('form', { name: 'Tell us' });
  await held.waitFor();
  await fits(hand, 'the form on a phone');
  assert.deepEqual(await small44(held), [], 'targets under 44px');
  await axe(hand, 'a form on a phone');
  await shot(hand, 'form-phone', true);
  await phones.close();

  const reader = { name: 'Rita Reader', email: 'rita@example.test', password: 'next-form-test-1' };
  await api('POST', '/api/users', { ...reader, workspaces: [{ id: ws.id, role: 'viewer' }] });
  const readers = await browser.newContext(wide);
  await (await signIn(readers, base, reader)).close();
  const rita = watch(await readers.newPage());
  await rita.goto(`${base}/p/${tasks.id}`);
  await rita.getByRole('tab', { name: 'Sign-up' }).click();
  const read = rita.getByRole('form', { name: 'Tell us' });
  await read.getByText('You can read this database but not add to it').waitFor();
  assert.equal(await read.getByRole('group', { name: 'Sharing' }).count(), 0, 'a reader is offered to share');
  assert.equal(await read.getByRole('textbox', { name: 'Heading' }).count(), 0, 'a reader is offered the heading');
  assert.equal(await send(read).getAttribute('aria-disabled'), 'true');
  await readers.close();

  // ---- Not in a document ----
  const doc = await api('POST', '/api/pages', { title: 'Plan', workspaceId: ws.id });
  await api('PATCH', `/api/pages/${doc.id}`, {
    content: { format: 'plate', blocks: [{ type: 'database', id: 'db', collectionId: tasks.id, local: JSON.stringify({ v: 2, viewId: 'own', views: [{ id: 'own', name: 'Ours', type: 'table' }] }), children: [{ text: '' }] }, { type: 'p', id: 'below', children: [{ text: 'Below' }] }] },
  });
  await page.goto(`${base}/p/${doc.id}`);
  // Its buttons show under the pointer.
  await page.locator('[data-row]').first().hover();
  await page.getByRole('button', { name: 'New view' }).click();
  await page.getByRole('menuitem', { name: 'Chart', exact: true }).waitFor();
  assert.equal(await page.getByRole('menuitem', { name: 'Form', exact: true }).count(), 0, 'a document is offered a form');
  assert.equal(schema.length, 14);
  assert.deepEqual(errors, []);
});
console.log('ok — a form: made, filled in, shared, sent by a visitor on a phone, its link replaced and revoked, a failed send that keeps everything');
