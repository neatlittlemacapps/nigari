import assert from 'node:assert/strict';
import { join } from 'node:path';
import { AxeBuilder } from '@axe-core/playwright';
import { eventually, focusIn, signIn, withNextFixture } from './fixture.mjs';
import { seedDatabase } from './database-seed.mjs';

// The list and the gallery of the new frontend (spec 036, slice 5, T024 to
// T028): the same rows as both, a box ticked in the list and a status set on a
// card, where a card's picture comes from and how that is changed, the
// keyboard, the row's menu, a new row, five hundred cards, a reader, a phone,
// and both in a document. That they show the same rows as the current frontend
// is next-database-parity.mjs. With NIGARI_SHOTS=<folder> it also takes the
// pictures for the review.

const VIEWS = [
  { id: 'list', name: 'Lines', type: 'list' },
  { id: 'cards', name: 'Cards', type: 'gallery' },
  { id: 'grouped', name: 'Lines by step', type: 'list', grouped: true, groupBy: 'step' },
  // A gallery has no groups; what it was grouped by stays for later.
  { id: 'kept', name: 'Cards by step', type: 'gallery', grouped: true, groupBy: 'step' },
  { id: 'none', name: 'Nothing', type: 'gallery', filters: [{ property: 'note', op: 'is', value: 'never' }] },
  { id: 'nolines', name: 'No lines', type: 'list', filters: [{ property: 'note', op: 'is', value: 'never' }] },
];
const GRADIENT = 'gradient:linear-gradient(135deg,#ffecd2,#fcb69f 55%,#e0846a)';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

await withNextFixture(async ({ browser, base, owner }) => {
  const scale = process.env.NIGARI_SHOTS ? 2 : 1;
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-US', deviceScaleFactor: scale });
  await (await signIn(context, base, owner)).close();
  const api = async (method, path, data) => {
    const r = await context.request.fetch(base + path, { method, data });
    assert(r.ok(), `${method} ${path}: HTTP ${r.status()} ${await r.text()}`);
    return r.json();
  };
  const me = (await api('GET', '/api/me')).user;
  const ws = (await api('GET', '/api/workspaces'))[0];
  const { tasks, rows, schema } = await seedDatabase(api, { workspaceId: ws.id, person: me.id, views: VIEWS });
  const upload = await context.request.post(`${base}/api/upload`, { multipart: { file: { name: 'dot.png', mimeType: 'image/png', buffer: PNG } } });
  const { url } = await upload.json();
  // A picture of every kind: a file's, a cover's, the row's symbol, none.
  await api('PATCH', `/api/pages/${rows.Launch.id}`, { icon: '🚀', cover: GRADIENT, propsPatch: { files: [{ url, name: 'dot.png' }] } });
  await api('PATCH', `/api/pages/${rows.Brochure.id}`, { icon: '📦', cover: GRADIENT });
  await api('PATCH', `/api/pages/${rows['Contact page'].id}`, { icon: '📮', tags: ['desk'] });
  const doc = await api('POST', '/api/pages', { title: 'Plan', workspaceId: ws.id });
  await api('PATCH', `/api/pages/${doc.id}`, {
    content: { format: 'plate', blocks: [{ type: 'p', id: 'above', children: [{ text: 'Above' }] }, { type: 'database', id: 'db', collectionId: tasks.id, local: JSON.stringify({ v: 2, viewId: 'own', views: [{ id: 'own', name: 'Ours', type: 'list' }, { id: 'pics', name: 'Pictures', type: 'gallery' }] }), children: [{ text: '' }] }] },
  });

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
  const value = async (title, prop) => (await api('GET', `/api/pages/${rows[title].id}`)).props[prop] ?? null;
  const stored = (title, prop, want) => is(() => value(title, prop), want, `${title}: ${prop}`);
  const axe = async (p, what) => {
    const { violations } = await new AxeBuilder({ page: p }).exclude('[data-base-ui-focus-guard]').analyze();
    assert.deepEqual(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes[0].target}`), [], `axe: ${what}`);
  };
  const shot = (p, name) => process.env.NIGARI_SHOTS && p.screenshot({ path: join(process.env.NIGARI_SHOTS, `${name}.png`) });
  const listOf = (p, view) => p.getByRole('grid', { name: `Tasks: ${view}`, exact: true });
  const galleryOf = (p, view) => p.getByRole('list', { name: `Tasks: ${view}`, exact: true });
  const line = (list, name) => list.locator('tr[data-row]').filter({ hasText: name });
  const card = (gallery, name) => gallery.getByRole('listitem').filter({ hasText: name });
  const names = (box) => () => box.locator('a[href^="/p/"]').evaluateAll((all) => all.map((a) => a.textContent.replace(/^\P{L}+/u, '')));
  const NAMES = ['Launch', 'Brochure', 'Contact page', 'Bare'];
  const open = (p, name) => p.getByRole('tab', { name, exact: true }).click();
  const viewNow = async (id) => (await api('GET', `/api/collections/${tasks.id}`)).views.find((v) => v.id === id);

  // ---- The list ----
  const page = watch(await context.newPage());
  const fetched = [];
  page.on('request', (r) => fetched.push(r.url()));
  const chunk = (name) => fetched.some((u) => u.includes(name));
  await page.goto(`${base}/p/${tasks.id}`);
  const list = listOf(page, 'Lines');
  await is(names(list), NAMES);
  assert(chunk('ListView'), 'the chunk has another name: the check below checks nothing');
  assert(!chunk('TableView') && !chunk('BoardView') && !chunk('GalleryView'), 'a list fetched another kind of view (SC-005)');
  assert.equal(await list.getByRole('columnheader').count(), 0, 'a list has headings');
  assert.equal(await list.locator('tfoot').count(), 0, 'a list has a foot');
  // Tags, then the first three properties behind the checkbox, no more.
  const cells = (name) => line(list, name).locator('td').evaluateAll((all) => all.filter((td) => td.title).map((td) => `${td.title}: ${td.textContent.trim()}`));
  await is(() => cells('Contact page'), ['Tags: #desk', 'Note: Short', 'Hours: 3', 'Kind: Website']);
  await axe(page, 'a list');
  await shot(page, 'list');

  // The box in front, by the pointer and by the keyboard.
  await line(list, 'Brochure').getByRole('checkbox').click();
  await stored('Brochure', 'check', true);
  await line(list, 'Bare').getByRole('checkbox').focus();
  await page.keyboard.press('Space');
  await stored('Bare', 'check', true);
  // A value in its place.
  await line(list, 'Brochure').getByRole('button', { name: 'Edit Note' }).click();
  await page.keyboard.type('Two pages');
  await page.keyboard.press('Enter');
  await stored('Brochure', 'note', 'Two pages');

  // One Tab stop, and from its first line to its last.
  await line(list, 'Launch').locator('a').focus();
  await page.keyboard.press('ArrowDown');
  await focusIn(page, `[data-line$="${rows.Brochure.id}"]`);
  await page.keyboard.press('Control+End');
  await focusIn(page, `[data-line$="${rows.Bare.id}"]`);

  // Its menu edits what it shows, and what it moves stays moved.
  await line(list, 'Bare').locator('a').focus();
  await page.keyboard.press('Shift+F10');
  await page.getByRole('menuitem', { name: 'Edit property', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Note', exact: true }).waitFor();
  assert.deepEqual((await page.getByRole('menuitem', { name: /^(Note|Hours|Kind|Step|Due)$/ }).allInnerTexts()).sort(), ['Hours', 'Kind', 'Note'], 'the menu offers a property the list does not show');
  await page.getByRole('menuitem', { name: 'Hours', exact: true }).click();
  await focusIn(page, 'input');
  await page.keyboard.type('7');
  await page.keyboard.press('Enter');
  await stored('Bare', 'hours', 7);
  await line(list, 'Bare').locator('a').focus();
  await page.keyboard.press('Control+Shift+ArrowUp');
  await is(names(list), ['Launch', 'Brochure', 'Bare', 'Contact page']);
  await line(list, 'Bare').locator('a').focus();
  await page.keyboard.press('Control+Shift+ArrowDown');
  await is(names(list), NAMES);

  // Its groups, which fold.
  await open(page, 'Lines by step');
  const grouped = listOf(page, 'Lines by step');
  await is(names(grouped), ['Brochure', 'Bare', 'Launch', 'Contact page']);
  await grouped.getByRole('button', { name: 'Rows of Next' }).click();
  await is(names(grouped), ['Launch', 'Contact page']);
  assert.equal(await grouped.getByRole('button', { name: /Calculate/ }).count(), 0, 'a list has figures');
  await grouped.getByRole('button', { name: 'New in Shipped' }).click();
  await grouped.getByRole('textbox', { name: 'Name' }).fill('Made here');
  await page.keyboard.press('Enter');
  const made = async (title) => (await api('GET', `/api/collections/${tasks.id}/rows?limit=1000`)).rows.find((r) => r.title === title);
  await eventually(async () => (await made('Made here'))?.props.step === 'done');
  await api('DELETE', `/api/pages/${(await made('Made here')).id}`);
  await open(page, 'No lines');
  await page.getByText('No rows match').waitFor();
  assert.equal(await listOf(page, 'No lines').count(), 0, 'an empty list is a grid without a line');

  // ---- The gallery ----
  await page.goto(`${base}/p/${tasks.id}?view=none`);
  await open(page, 'Cards');
  const gallery = galleryOf(page, 'Cards');
  await is(names(gallery), NAMES);
  /** What each card has for a picture. */
  const pictures = (box) => () =>
    box.getByRole('listitem').evaluateAll((all) =>
      all.map((c) => {
        const img = c.querySelector('img');
        if (img) return img.naturalWidth ? 'image' : 'loading';
        if (c.querySelector('linearGradient')) return `gradient ${[...c.querySelectorAll('stop')].map((s) => s.getAttribute('stop-color')).join(' ')}`;
        const over = c.querySelector('a').closest('div').previousElementSibling;
        return over?.querySelector('svg') ? over.textContent || 'placeholder' : 'none';
      }),
    );
  const TONES = 'gradient #ffecd2 #fcb69f #e0846a';
  await is(pictures(gallery), ['image', TONES, '📮', 'placeholder'], 'the pictures, automatically');
  const contact = await card(gallery, 'Contact page').innerText();
  for (const word of ['#desk', 'Website', 'Shipped', 'Hours', '3', 'Short']) assert(contact.includes(word), `the card does not show ${word}: ${contact}`);
  assert.equal(await card(gallery, 'Contact page').locator('a').innerText(), 'Contact page', 'a symbol that is the picture stands by the name too');
  // As wide and, in a line, as high as each other.
  const boxes = await gallery.getByRole('listitem').evaluateAll((all) => all.map((c) => c.firstElementChild.nextElementSibling.firstElementChild.getBoundingClientRect()).map((b) => [Math.round(b.width), Math.round(b.height), Math.round(b.y)]));
  assert.equal(new Set(boxes.map((b) => String(b))).size, 1, `the cards of a line differ: ${JSON.stringify(boxes)}`);
  // Options that go on over a second line stood against the first one.
  const spots = await card(gallery, 'Launch').locator('[title="Kind"], [title="Tags"], [title="Step"]').evaluateAll((all) => all.map((f) => f.getBoundingClientRect()).map((b) => [b.top, b.bottom]));
  const [first] = spots, second = spots.find(([top]) => top >= first[1] - 1);
  assert(second, `the options of a card fit on one line, so this checks nothing: ${JSON.stringify(spots)}`);
  assert(second[0] - first[1] >= 4, `the lines of a card's options touch: ${JSON.stringify(spots)}`);
  await axe(page, 'a gallery');
  await shot(page, 'gallery');

  // All of a row is there to be read, not a board card's choice of it: a link
  // by its words, "none", every option of many (code review, 2026-12-28).
  assert((await card(gallery, 'Launch').innerText()).includes('example.com'), 'a link on a card is a sign without words');
  const MANY = ['Red', 'Blue', 'Green', 'Black', 'White'].map((name) => ({ id: name.toLowerCase(), name, color: '#337ea9' }));
  await api('PUT', `/api/collections/${tasks.id}`, { schema: [...schema, { id: 'colours', name: 'Colours', type: 'multiselect', options: MANY }] });
  await api('PATCH', `/api/pages/${rows.Bare.id}`, { propsPatch: { note: 'none', colours: MANY.map((o) => o.id) } });
  await page.reload();
  await eventually(async () => (await card(gallery, 'Bare').innerText()).includes('White'));
  const bare = await card(gallery, 'Bare').innerText();
  for (const word of ['none', ...MANY.map((o) => o.name)]) assert(bare.includes(word), `the card does not show ${word}: ${bare}`);
  // What a value opened is drawn elsewhere: a right click in it is the
  // browser's, not the card's menu.
  await card(gallery, 'Bare').getByRole('button', { name: 'Red' }).click();
  const search = page.getByRole('dialog', { name: 'Colours' }).getByRole('combobox');
  await search.click({ button: 'right' });
  await page.keyboard.press('Shift+F10');
  assert.equal(await page.getByRole('menuitem').count(), 0, "a right click in the options opens the card's menu");
  await page.keyboard.press('Escape');
  await page.getByRole('dialog', { name: 'Colours' }).waitFor({ state: 'detached' });
  await api('PUT', `/api/collections/${tasks.id}`, { schema });
  await api('PATCH', `/api/pages/${rows.Bare.id}`, { propsPatch: { note: null } });
  await page.reload();
  await is(async () => (await names(gallery)()).length, 4);

  // A status set on a card.
  await card(gallery, 'Contact page').getByRole('button', { name: 'Shipped' }).click();
  await page.getByRole('dialog', { name: 'Step' }).getByRole('option', { name: 'Doing', exact: true }).click();
  await stored('Contact page', 'step', 'doing');
  await page.keyboard.press('Escape');
  await page.getByRole('dialog', { name: 'Step' }).waitFor({ state: 'detached' });
  // One without a value, from the menu, which offers what a card can change.
  await card(gallery, 'Bare').locator('a').focus();
  await page.keyboard.press('Shift+F10');
  await page.getByRole('menuitem', { name: 'Edit property', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Kind', exact: true }).waitFor();
  assert.deepEqual((await page.getByRole('menuitem', { name: /^(Note|Hours|Kind|Tags|Step|Due)$/ }).allInnerTexts()).sort(), ['Kind', 'Step', 'Tags']);
  await page.getByRole('menuitem', { name: 'Kind', exact: true }).click();
  await page.getByRole('dialog', { name: 'Kind' }).getByRole('option', { name: 'App', exact: true }).click();
  await stored('Bare', 'kind', 'app');
  await page.keyboard.press('Escape');
  await page.getByRole('dialog', { name: 'Kind' }).waitFor({ state: 'detached' });

  // By keyboard: one Tab stop, then the arrows; Tab into a card, Escape out.
  await card(gallery, 'Launch').locator('a').focus();
  assert.equal(await gallery.locator('a[tabindex="0"], a:not([tabindex])').count(), 1, 'more than one card is a Tab stop');
  await page.keyboard.press('ArrowRight');
  await focusIn(page, `a[href="/p/${rows.Brochure.id}"]`);
  await page.keyboard.press('End');
  await focusIn(page, `a[href="/p/${rows.Bare.id}"]`);
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-description')), 'Edit Kind');
  await page.keyboard.press('Escape');
  await focusIn(page, `a[href="/p/${rows.Bare.id}"]`);
  await page.keyboard.press('Control+Home');
  await focusIn(page, `a[href="/p/${rows.Launch.id}"]`);
  // Renamed in place, and the focus is on the name again.
  await page.keyboard.press('Shift+F10');
  await page.getByRole('menuitem', { name: 'Rename', exact: true }).click();
  await gallery.getByRole('textbox', { name: 'Name' }).fill('Launch day');
  await page.keyboard.press('Enter');
  await eventually(async () => (await api('GET', `/api/pages/${rows.Launch.id}`)).title === 'Launch day');
  await focusIn(page, `a[href="/p/${rows.Launch.id}"]`);
  await api('PATCH', `/api/pages/${rows.Launch.id}`, { title: 'Launch' });
  // A card that goes leaves the focus on the one that takes its place.
  await card(gallery, 'Brochure').locator('a').focus();
  await api('DELETE', `/api/pages/${rows.Brochure.id}`);
  await focusIn(page, `a[href="/p/${rows['Contact page'].id}"]`);
  await api('POST', `/api/pages/${rows.Brochure.id}/restore`);
  await eventually(async () => (await names(gallery)()).includes('Brochure'));

  // Where the picture comes from.
  const from = async (choice) => {
    await open(page, 'Cards');
    await page.getByRole('menuitem', { name: /^Card image/ }).click();
    await page.getByRole('menuitemradio', { name: choice, exact: true }).click();
    await page.keyboard.press('Escape');
    await page.getByRole('menuitem').first().waitFor({ state: 'detached' });
  };
  const seen = async () => Object.fromEntries((await names(gallery)()).map((n, i) => [n, i]));
  const pictureOf = async (name) => (await pictures(gallery)())[(await seen())[name]];
  await from('Page cover');
  await is(() => pictureOf('Launch'), TONES);
  await is(() => pictureOf('Contact page'), 'placeholder');
  await from('Papers');
  await is(() => pictureOf('Launch'), 'image');
  await is(async () => (await viewNow('cards')).cardImage, 'prop:files');
  await from('No image');
  await is(async () => [...new Set(await pictures(gallery)())], ['none']);
  await from('Automatic');
  await is(async () => (await viewNow('cards')).cardImage ?? null, null);
  // One that does not load is a placeholder.
  await api('PATCH', `/api/pages/${rows.Bare.id}`, { cover: '/files/no-such-file.png' });
  await page.reload();
  await is(() => pictureOf('Bare'), 'placeholder');

  // Kept groups are not a gallery's, and not lost.
  await open(page, 'Cards by step');
  await is(async () => (await names(galleryOf(page, 'Cards by step'))()).length, 4);
  assert.equal(await page.getByRole('button', { name: /^Group/ }).count(), 0, 'a gallery offers groups');
  assert.equal((await viewNow('kept')).groupBy, 'step');
  await open(page, 'Nothing');
  await page.getByText('No rows match').waitFor();

  // ---- Both offered, and one turned into the other ----
  await page.getByRole('button', { name: 'New view' }).click();
  await page.getByRole('menuitem', { name: 'Gallery', exact: true }).click();
  await page.getByRole('dialog', { name: 'Rename view' }).waitFor();
  await page.keyboard.press('Escape');
  const fresh = galleryOf(page, 'Gallery');
  await is(async () => (await names(fresh)()).length, 4);
  await open(page, 'Gallery');
  await page.getByRole('menuitem', { name: /^Layout/ }).click();
  await page.getByRole('menuitemradio', { name: 'List', exact: true }).click();
  // Named after its kind still, so it is named after the new one.
  await is(async () => (await names(listOf(page, 'List'))()).length, 4);
  await eventually(async () => (await api('GET', `/api/collections/${tasks.id}`)).views.at(-1).type === 'list');
  await api('PUT', `/api/collections/${tasks.id}`, { views: VIEWS });

  // ---- A reader ----
  const reader = { name: 'Rita Reader', email: 'rita@example.test', password: 'next-list-test-1' };
  await api('POST', '/api/users', { ...reader, workspaces: [{ id: ws.id, role: 'viewer' }] });
  const theirs = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-US' });
  await (await signIn(theirs, base, reader)).close();
  const reading = watch(await theirs.newPage());
  await reading.goto(`${base}/p/${tasks.id}`);
  const readList = listOf(reading, 'Lines');
  await line(readList, 'Launch').waitFor();
  assert.equal(await readList.getByRole('button', { name: /^Edit/ }).count(), 0, 'a reader is offered an edit in a list');
  assert(await line(readList, 'Launch').getByRole('checkbox').isDisabled(), 'a reader can tick a box');
  await open(reading, 'Cards');
  const readCards = galleryOf(reading, 'Cards');
  await card(readCards, 'Launch').waitFor();
  assert.equal(await readCards.locator('button:not([aria-hidden=true])').count(), 0, 'a reader is offered an edit on a card');
  assert(!(await card(readCards, 'Bare').innerText()).includes('Tags'), 'a reader sees the name of a value that is not there');
  await theirs.close();

  // ---- A phone ----
  const phones = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-US', hasTouch: true, isMobile: true, deviceScaleFactor: scale, storageState: await context.storageState() });
  const hand = watch(await phones.newPage());
  await hand.goto(`${base}/p/${tasks.id}`);
  const lines = listOf(hand, 'Lines');
  await line(lines, 'Launch').waitFor();
  const small = (box, what) =>
    box.locator(what).evaluateAll((all) => all.map((el) => [el.getAttribute('aria-label') || el.textContent, el.getBoundingClientRect()]).filter(([, b]) => b.height < 44 || b.width < 44).map(([n, b]) => `${n} ${b.width}x${b.height}`));
  const page390 = () => hand.evaluate(() => document.documentElement.scrollWidth);
  assert.equal(await page390(), 390, 'the page is wider than the phone');
  assert.deepEqual(await small(lines, 'a, button:not([aria-hidden=true]), [role=checkbox]'), [], 'targets under 44px in a list');
  // The rows scroll sideways together: a value stays under its like (#906).
  const hours = () => lines.locator('td[title=Hours]').evaluateAll((all) => [...new Set(all.map((td) => Math.round(td.getBoundingClientRect().x)))]);
  const [before] = await hours();
  await lines.evaluate((el) => (el.parentElement.scrollLeft = 120));
  await is(hours, [before - 120], 'the rows do not scroll together');
  await line(lines, 'Bare').getByRole('checkbox').tap();
  await stored('Bare', 'check', false);
  await axe(hand, 'a list on a phone');
  await shot(hand, 'list-phone');
  await hand.getByRole('button', { name: /^View:/ }).tap();
  await hand.getByRole('menuitemradio', { name: 'Cards', exact: true }).tap();
  const tall = galleryOf(hand, 'Cards');
  await card(tall, 'Launch').waitFor();
  assert.equal(await page390(), 390, 'the page is wider than the phone');
  const lefts = await tall.getByRole('listitem').evaluateAll((all) => all.map((c) => c.getBoundingClientRect()).map((b) => [b.x, Math.round(b.width)]));
  assert.deepEqual([...new Set(lefts.map(String))], ['16,358'], 'one card to a line');
  // The name's link lies over the whole card.
  assert.deepEqual(await small(tall, 'button:not([aria-hidden=true])'), [], 'targets under 44px on a card');
  await axe(hand, 'a gallery on a phone');
  await shot(hand, 'gallery-phone');
  await card(tall, 'Bare').getByRole('button', { name: 'Row actions: Bare' }).tap();
  await hand.getByRole('menuitem', { name: 'Rename', exact: true }).waitFor();
  await phones.close();

  // ---- In a document: the first 25 rows, and more ----
  for (let i = 0; i < 30; i++) await api('POST', '/api/pages', { parentId: tasks.id, title: `Row ${i}` });
  await page.goto(`${base}/p/${doc.id}`);
  const embed = page.getByRole('region', { name: 'Tasks' });
  const ours = listOf(embed, 'Ours');
  await is(async () => (await names(ours)()).length, 25);
  await embed.getByRole('button', { name: /^Show more/ }).click();
  await is(async () => (await names(ours)()).length, 34);
  await open(embed, 'Pictures');
  const inside = galleryOf(embed, 'Pictures');
  await is(async () => (await names(inside)()).length, 25);
  await shot(page, 'gallery-embed');
  await card(inside, 'Contact page').getByRole('button', { name: 'Doing' }).click();
  await page.getByRole('dialog', { name: 'Step' }).getByRole('option', { name: 'Shipped', exact: true }).click();
  await stored('Contact page', 'step', 'done');
  await page.keyboard.press('Escape');
  await embed.getByRole('button', { name: /^Show more/ }).click();
  await is(async () => (await names(inside)()).length, 34);

  // ---- Many cards: those near the screen, all of them by keyboard ----
  for (let i = 0; i < 270; i += 30) await Promise.all(Array.from({ length: 30 }, (_, k) => api('POST', '/api/pages', { parentId: tasks.id, title: `Card ${i + k}` })));
  await page.goto(`${base}/p/${tasks.id}`);
  await open(page, 'Cards');
  await is(() => gallery.locator('[data-card]').count(), 304);
  await eventually(async () => (await gallery.getByRole('listitem').count()) < 100);
  const last = (await gallery.locator('[data-card]').last().getAttribute('data-card'));
  await card(gallery, 'Launch').locator('a').focus();
  await page.keyboard.press('Control+End');
  await focusIn(page, `a[href="/p/${last}"]`);
  assert.equal(await gallery.locator(`[data-card="${last}"]`).getAttribute('aria-posinset'), '304');
  assert((await gallery.getByRole('listitem').count()) < 150, 'cards far from the screen stay drawn');

  assert.deepEqual(errors, []);
  console.log('ok: a list and a gallery of the same rows');
});
