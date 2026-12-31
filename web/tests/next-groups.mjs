import assert from 'node:assert/strict';
import { join } from 'node:path';
import { AxeBuilder } from '@axe-core/playwright';
import { eventually, signIn, withNextFixture } from './fixture.mjs';
import { seedDatabase } from './database-seed.mjs';

// A table in groups, and the figures under its columns (spec 035, slice 6,
// T032 to T035): grouping, a group's order, period, hiding and folding; every
// calculation against a known set of rows; + New in a group and where its
// value cannot be written; + New group; the lock, a reader, the keyboard and a
// phone. With NIGARI_SHOTS=<folder> it also takes the pictures for the review.

const VIEWS = [
  { id: 'all', name: 'All', type: 'table' },
  { id: 'sums', name: 'Sums', type: 'table', hidden: ['note', 'kind', 'tags', 'link', 'who', 'goal', 'list', 'files', 'twice', 'seen'] },
];

await withNextFixture(async ({ browser, base, owner }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', deviceScaleFactor: process.env.NIGARI_SHOTS ? 2 : 1 });
  await (await signIn(context, base, owner)).close();
  const api = async (method, path, data) => {
    const r = await context.request.fetch(base + path, { method, data });
    assert(r.ok(), `${method} ${path}: HTTP ${r.status()} ${await r.text()}`);
    return r.json();
  };
  const me = (await api('GET', '/api/me')).user;
  const ws = (await api('GET', '/api/workspaces'))[0];
  const { tasks } = await seedDatabase(api, { workspaceId: ws.id, person: me.id, views: VIEWS });
  const url = `${base}/p/${tasks.id}`;
  const viewNow = async (id) => (await api('GET', `/api/collections/${tasks.id}`)).views.find((v) => v.id === id);
  const foldedNow = async (id) => (await api('GET', `/api/collections/${tasks.id}/personal`)).states[id]?.foldedGroups ?? [];

  const errors = [];
  const newPage = async (from = context) => {
    const p = await from.newPage();
    p.setDefaultTimeout(10000);
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(url);
    return p;
  };
  const eventuallyIs = async (read, want, why) => {
    const same = async () => JSON.stringify(await read()) === JSON.stringify(want);
    await eventually(same).catch(async () => assert.deepEqual(await read(), want, why));
  };
  const axe = async (p, what) => {
    // Base UI's focus guards, in every menu and not of ours: hidden from a
    // screen reader and yet focusable, to send the focus on at a menu's edge.
    const { violations } = await new AxeBuilder({ page: p }).exclude('[data-base-ui-focus-guard]').analyze();
    const bad = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    assert.deepEqual(bad.map((v) => `${v.id}: ${v.nodes[0].target}`), [], `axe: ${what}`);
  };
  const shot = (p, name) => process.env.NIGARI_SHOTS && p.screenshot({ path: join(process.env.NIGARI_SHOTS, `${name}.png`) });

  /** Each group's name, count and rows, as drawn: "Doing 1: Launch". */
  const drawn = (p) => () =>
    p.evaluate(() => {
      const out = [];
      for (const el of document.querySelectorAll('main button[aria-expanded][aria-label^="Rows of "], main [role=img][aria-label*=" row"], main a[href^="/p/"]')) {
        const last = out.at(-1);
        if (el.tagName === 'BUTTON') out.push({ name: el.getAttribute('aria-label').slice(8), rows: [] });
        else if (!last) continue;
        else if (el.tagName === 'A') last.rows.push(el.textContent.trim());
        else last.count = el.textContent;
      }
      return out.map((g) => `${g.name} ${g.count}: ${g.rows.join(', ')}`);
    });
  const names = (p) => async () => (await drawn(p)()).map((g) => g.replace(/ \d+:.*$/, ''));
  const groupButton = (p) => p.getByRole('button', { name: /^Group(: .*)?$/ });
  const fromMain = async (p, item, role = 'menuitem') => {
    await groupButton(p).click();
    await p.getByRole(role, { name: item }).click();
  };
  const pick = async (p, name) => {
    await p.getByRole('dialog', { name: 'Group by' }).getByRole('option', { name, exact: true }).click();
    await p.getByRole('dialog').waitFor({ state: 'detached' });
  };
  const by = async (p, name) => {
    await fromMain(p, /^Group by: /);
    await pick(p, name);
    await p.getByRole('button', { name: `Group: ${name}` }).waitFor();
  };
  const focused = (p) => () => p.evaluate(() => document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent);
  const actions = (p, group) => p.getByRole('button', { name: `Group actions: ${group}`, exact: true });
  const fold = (p, group) => p.getByRole('button', { name: `Rows of ${group}`, exact: true });
  const foot = (p, column) => p.locator('tfoot').getByRole('button', { description: `Calculate ${column}` });

  const page = await newPage();
  await page.locator('tr[data-row]').first().waitFor();
  /** The one hidden group, shown by its eye in the list of groups. */
  const showHidden = async (name) => {
    await fromMain(page, 'Groups (1 hidden)');
    await page.getByRole('dialog', { name: 'Groups' }).getByRole('button', { name: `Show ${name}`, exact: true }).click();
    await page.getByRole('button', { name: `Hide ${name}`, exact: true }).waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'detached' });
  };

  // ---- Grouping ----
  await groupButton(page).click();
  await page.getByRole('combobox', { expanded: true }).fill('ste');
  assert.deepEqual(await page.getByRole('option').allTextContents(), ['Step'], 'a checklist cannot group');
  await page.getByRole('combobox', { expanded: true }).fill('');
  assert.deepEqual(await page.getByRole('option').allTextContents(), ['Ready', 'Kind', 'Tags', 'Step', 'Due', 'Who', 'Goal', 'Twice'], 'what groups');
  await axe(page, 'the list of properties');
  await pick(page, 'Step');
  await eventuallyIs(drawn(page), ['Next 2: Brochure, Bare', 'Doing 1: Launch', 'Shipped 1: Contact page'], 'by status');
  await eventuallyIs(focused(page), 'Group: Step', 'the focus after a pick');
  await eventuallyIs(async () => [(await viewNow('all')).grouped, (await viewNow('all')).groupBy], [true, 'step'], 'stored for everyone');
  await axe(page, 'groups');
  await shot(page, 'groups');

  await groupButton(page).click();
  await axe(page, 'the Group menu');
  await shot(page, 'group-menu');
  await page.keyboard.press('Escape');
  await eventuallyIs(focused(page), 'Group: Step', 'the focus after Escape');
  await fromMain(page, 'Reverse order', 'menuitemcheckbox');
  await eventuallyIs(names(page), ['Shipped', 'Doing', 'Next'], 'reversed');
  await fromMain(page, 'Reverse order', 'menuitemcheckbox');
  await fromMain(page, 'Use status groups', 'menuitemcheckbox');
  await eventuallyIs(names(page), ['To-do', 'In progress', 'Complete'], 'by status groups');
  assert.equal(await page.getByRole('button', { name: 'New group' }).count(), 0, 'a status group is no option to add');
  assert.equal(await page.getByRole('button', { name: /^New in / }).count(), 0, 'a status group is no value to write');
  await fromMain(page, 'Use status groups', 'menuitemcheckbox');
  await eventuallyIs(names(page), ['Next', 'Doing', 'Shipped']);

  // Folding is one's own; hiding everyone's.
  await fold(page, 'Doing').click();
  await eventuallyIs(drawn(page), ['Next 2: Brochure, Bare', 'Doing 1: ', 'Shipped 1: Contact page'], 'folded');
  await eventuallyIs(() => foldedNow('all'), ['doing']);
  await actions(page, 'Next').click();
  await axe(page, 'a group’s menu');
  await page.getByRole('menuitem', { name: 'Collapse all groups' }).click();
  await eventuallyIs(async () => (await drawn(page)()).map((g) => g.split(': ')[1]), ['', '', '']);
  await eventuallyIs(focused(page), 'Group actions: Next', 'the focus after a group’s menu');
  await fromMain(page, 'Expand all groups');
  await eventuallyIs(() => foldedNow('all'), [], 'expanded');
  await actions(page, 'Doing').click();
  await page.getByRole('menuitem', { name: 'Hide group' }).click();
  await eventuallyIs(names(page), ['Next', 'Shipped']);
  assert.deepEqual((await viewNow('all')).hiddenGroups, ['doing']);
  await showHidden('Doing');
  await eventuallyIs(names(page), ['Next', 'Doing', 'Shipped'], 'shown again');
  // The toolbar's + New: its group unfolds, and a hidden one is said.
  const plusNew = page.getByRole('button', { name: 'New', exact: true });
  await fold(page, 'Next').click();
  await plusNew.click();
  await page.getByRole('textbox', { name: /Name/ }).waitFor();
  await page.keyboard.type('Extra');
  await page.keyboard.press('Enter');
  await eventuallyIs(async () => (await drawn(page)())[0], 'Next 3: Brochure, Bare, Extra', 'a new row in a folded group');
  await actions(page, 'Next').click();
  await page.getByRole('menuitem', { name: 'Hide group' }).click();
  await eventuallyIs(names(page), ['Doing', 'Shipped']);
  await plusNew.click();
  await page.getByText('The new row is in a hidden group').waitFor();
  assert.equal(await page.getByRole('textbox', { name: /Name/ }).count(), 0);
  await showHidden('Next');
  await eventuallyIs(async () => (await drawn(page)())[0], 'Next 4: Brochure, Bare, Extra, Untitled');
  for (const t of ['Extra', 'Untitled']) {
    const at = await page.locator('tr[data-row]', { hasText: t }).getAttribute('data-row');
    await api('DELETE', `/api/pages/${at}`);
  }
  await eventuallyIs(async () => (await drawn(page)())[0], 'Next 2: Brochure, Bare');
  // A right click on a header is its menu too.
  await page.locator('[data-line="group next"], [data-line="group todo"]').first().click({ button: 'right' });
  await page.getByRole('menu', { name: 'Group actions' }).waitFor();
  await page.keyboard.press('Escape');

  // A date by its period, and every property that groups.
  await by(page, 'Due');
  await eventuallyIs(names(page), ['March 2020', 'January 2031', 'No Due']);
  assert.equal(await page.getByRole('button', { name: /^New in / }).count(), 0, 'a month is no value to write');
  for (const [period, want] of [['Year', ['2020', '2031', 'No Due']], ['Week', ['Week of Mar 9, 2020', 'Week of Dec 30, 2030', 'No Due']], ['Day', ['Mar 14, 2020', 'Jan 2, 2031', 'No Due']]]) {
    await groupButton(page).click();
    await page.getByRole('menuitem', { name: 'Period' }).click();
    await page.getByRole('menuitemradio', { name: period }).click();
    await eventuallyIs(names(page), want, period);
  }
  for (const [name, want] of [
    ['Kind', ['Website 2: Launch, Contact page', 'Print 1: Brochure', 'No Kind 1: Bare']],
    ['Tags', ['Website 1: Launch', 'App 1: Launch', 'No Tags 3: Brochure, Contact page, Bare']],
    ['Ready', ['Checked 1: Launch', 'Unchecked 3: Brochure, Contact page, Bare']],
    ['Who', [`${me.name} 1: Launch`, 'No Who 3: Brochure, Contact page, Bare']],
    ['Goal', ['Grow 1: Launch', 'No Goal 3: Brochure, Contact page, Bare']],
    ['Twice', ['5 1: Brochure', '6 1: Contact page', '16 1: Launch', '0 1: Bare']],
  ]) {
    await by(page, name);
    await eventuallyIs(async () => (await drawn(page)()).sort(), [...want].sort(), name);
  }
  assert.equal(await page.getByRole('button', { name: /^New in / }).count(), 0, 'a formula is no value to write');

  // ---- A value changed in its group ----
  await by(page, 'Tags');
  // The tick, the name, Note, Hours, Kind, then Tags.
  const tags = page.locator('tr[data-row]', { hasText: 'Launch' }).first().getByRole('gridcell').nth(5);
  await tags.click();
  const list = page.getByRole('dialog', { name: /Tags/ });
  await list.getByRole('option', { name: 'Website' }).click();
  await eventually(async () => (await list.getByRole('option', { name: 'Website' }).getAttribute('aria-selected')) !== 'true');
  assert.equal(await list.isVisible(), true, 'the row left its group while its value was being picked');
  await list.getByRole('option', { name: 'Print' }).click();
  await page.keyboard.press('Escape');
  await eventuallyIs(names(page), ['App', 'Print', 'No Tags'], 'then it moves');

  // ---- + New in a group ----
  await by(page, 'Kind');
  await fold(page, 'Print').click();
  await page.getByRole('button', { name: 'New in Print' }).click();
  await page.getByRole('textbox', { name: /Name/ }).waitFor();
  await page.keyboard.type('Flyer');
  await page.keyboard.press('Enter');
  await eventuallyIs(async () => (await drawn(page)()).find((g) => g.startsWith('Print')), 'Print 2: Brochure, Flyer', 'made in its group, which unfolds');
  await page.getByRole('button', { name: 'New in No Kind' }).click();
  await page.getByRole('textbox', { name: /Name/ }).waitFor();
  await page.keyboard.press('Escape');
  await eventuallyIs(async () => (await drawn(page)()).find((g) => g.startsWith('No Kind'))?.slice(0, 9), 'No Kind 2');
  await by(page, 'Step');
  assert.deepEqual(await page.getByRole('button', { name: /^New in / }).evaluateAll((all) => all.map((b) => b.getAttribute('aria-label'))), ['New in Next', 'New in Doing', 'New in Shipped'], 'a new row always has a status');

  // ---- + New group ----
  await page.getByRole('button', { name: 'New group' }).click();
  const panel = page.getByRole('dialog', { name: 'New group' });
  await eventuallyIs(() => page.evaluate(() => document.activeElement?.tagName), 'INPUT', 'the name takes the focus');
  await page.keyboard.type('Waiting');
  await panel.getByRole('button', { name: 'In progress' }).click();
  await axe(page, 'a new group');
  await shot(page, 'new-group');
  await page.keyboard.press('Tab');
  await panel.getByRole('button', { name: 'Add' }).click();
  await panel.waitFor({ state: 'detached' });
  await eventually(async () => (await names(page)()).includes('Waiting'));
  const step = (await api('GET', `/api/collections/${tasks.id}`)).schema.find((p) => p.id === 'step');
  assert.equal(step.options.find((o) => o.name === 'Waiting').group, 'in_progress', 'the group of the new status');
  assert.equal((await viewNow('all')).showEmptyGroups ?? null, null, 'Show empty groups was turned on for everyone');
  const other = await newPage();
  await other.locator('tr[data-row]').first().waitFor();
  assert.equal((await names(other)()).includes('Waiting'), false, 'the empty group shows to someone who did not add it');
  await other.close();
  await page.getByRole('button', { name: 'New in Waiting' }).click();
  await page.getByRole('textbox', { name: /Name/ }).waitFor();
  await page.keyboard.type('Reply');
  await page.keyboard.press('Enter');
  await eventuallyIs(async () => (await drawn(page)()).find((g) => g.startsWith('Waiting')), 'Waiting 1: Reply');
  await fromMain(page, 'Show empty groups', 'menuitemcheckbox');
  await eventually(async () => (await viewNow('all')).showEmptyGroups === true);
  await fromMain(page, 'Remove grouping');
  await eventuallyIs(names(page), [], 'no longer grouped');
  assert.equal((await viewNow('all')).groupBy, 'step', 'the property is kept, as in the current frontend');

  // ---- Every calculation, against the four rows of the seed ----
  for (const r of ['Flyer', 'Reply', 'Untitled']) {
    const row = page.locator('tr[data-row]', { hasText: r }).first();
    const id = (await row.locator('a[href^="/p/"]').getAttribute('href')).split('/').pop();
    await api('DELETE', `/api/pages/${id}`);
  }
  await page.getByRole('tab', { name: 'Sums' }).click();
  await eventuallyIs(() => page.locator('tr[data-row]').count(), 4);
  const choose = async (p, column, calc) => {
    await p.locator('tfoot').getByRole('button', { name: new RegExp(`^Calculate ${column}$`) }).or(foot(p, column)).click();
    await p.getByRole('menu', { name: `Calculate ${column}` }).getByRole('menuitemradio', { name: calc, exact: true }).click();
    await p.getByRole('menu').waitFor({ state: 'detached' });
  };
  await foot(page, 'Hours').click();
  assert.deepEqual(await page.getByRole('menuitemradio').allTextContents(), ['None', 'Count', 'Filled', 'Empty', 'Percent filled', 'Sum', 'Average', 'Minimum', 'Maximum'], 'a number’s calculations');
  assert.equal(await page.getByRole('menuitemradio', { name: 'Sum' }).getAttribute('aria-checked'), 'true', 'its default');
  await axe(page, 'the calculations');
  await shot(page, 'calculate');
  await page.keyboard.press('Escape');
  for (const [column, calc, want] of [
    ['Hours', 'Count', 'Count 4'],
    ['Hours', 'Filled', '3 filled'],
    ['Hours', 'Empty', '1 empty'],
    ['Hours', 'Percent filled', '75% filled'],
    ['Hours', 'Minimum', 'Minimum 2.5'],
    ['Hours', 'Maximum', 'Maximum 8'],
    ['Hours', 'Sum', 'Σ 13.5'],
    ['Hours', 'Average', 'Average 4.5'],
    ['Due', 'Latest', 'Latest Jan 2, 2031'],
    ['Due', 'Earliest', 'Earliest Mar 14, 2020'],
    ['Ready', 'Percent filled', '25%'],
  ]) {
    await choose(page, column, calc);
    await eventuallyIs(() => foot(page, column).textContent(), want, `${column}: ${calc}`);
  }
  await eventuallyIs(async () => (await viewNow('sums')).calcs, { hours: 'avg', due: 'earliest', check: 'percent_filled' }, 'stored on the view');

  // In groups: the same choice for each. The column it is grouped by says
  // nothing unasked.
  await groupButton(page).click();
  await pick(page, 'Step');
  await eventuallyIs(names(page), ['Next', 'Doing', 'Waiting', 'Shipped'], 'the added group stays until the screen is left');
  const footOf = (key) => page.locator(`[data-line="foot ${key}"]`).evaluateAll((cells) => cells.map((c) => c.textContent).filter(Boolean));
  await eventuallyIs(() => footOf('doing'), ['100%', '1 row', 'Average 8', 'Earliest Mar 14, 2020'], 'a group’s figures');
  // From the heading, with the keyboard alone.
  await page.getByRole('columnheader', { name: /Step/ }).focus();
  await page.keyboard.press('Shift+F10');
  await page.getByRole('menu', { name: 'Step: property actions' }).getByRole('menuitem', { name: 'Calculate' }).press('ArrowRight');
  await page.getByRole('menuitemradio', { name: 'Count' }).press('Enter');
  await eventuallyIs(() => footOf('doing'), ['100%', '1 row', 'Average 8', 'Count 1', 'Earliest Mar 14, 2020'], 'chosen, so it shows');
  await eventuallyIs(() => page.evaluate(() => document.activeElement?.getAttribute('data-line')), 'head', 'the focus after the heading’s menu');
  await shot(page, 'totals');
  // The arrows reach a group's foot too, and Enter opens it.
  await page.locator('[data-line="foot doing"]').nth(2).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('menu').waitFor();
  await page.keyboard.press('Escape');
  await eventuallyIs(() => page.evaluate(() => document.activeElement?.getAttribute('data-line')), 'foot doing', 'the focus after a foot’s menu');

  // Every column none: no line at all (FR-004).
  for (const column of ['Hours', 'Due', 'Ready', 'Step']) await choose(page, column, 'None');
  await eventuallyIs(() => page.locator('tfoot').count(), 0, 'a line that says nothing');
  assert.equal(await page.locator('[data-line^="foot"]').count(), 0);
  // The checkbox's column has no word in its heading, and still a menu.
  await page.getByRole('columnheader', { name: 'Ready' }).getByRole('button', { name: 'Ready: property actions' }).click();
  await page.getByRole('menuitem', { name: 'Calculate' }).click();
  await page.getByRole('menuitemradio', { name: 'Filled', exact: true }).click();
  await eventuallyIs(() => foot(page, 'Ready').textContent(), '1', 'the checkbox’s total back');
  await choose(page, 'Ready', 'None');
  await page.getByRole('columnheader', { name: /Hours/ }).getByRole('button').click();
  await page.getByRole('menuitem', { name: 'Calculate' }).click();
  await page.getByRole('menuitemradio', { name: 'Average' }).click();
  await eventuallyIs(() => foot(page, 'Hours').textContent(), 'Average 4.5', 'back from its heading');

  // Every group hidden: said, with the way back.
  for (const g of ['Next', 'Doing', 'Waiting', 'Shipped']) {
    await actions(page, g).click();
    await page.getByRole('menuitem', { name: 'Hide group' }).click();
    await actions(page, g).waitFor({ state: 'detached' });
  }
  await page.getByText('Every group is hidden. Show one from the Group menu.').waitFor();
  await axe(page, 'every group hidden');
  await api('PUT', `/api/collections/${tasks.id}`, { views: (await api('GET', `/api/collections/${tasks.id}`)).views.map((v) => (v.id === 'sums' ? { ...v, hiddenGroups: undefined } : v)) });

  // ---- Locked, and a reader ----
  await api('PUT', `/api/collections/${tasks.id}/lock`);
  await page.reload();
  await fold(page, 'Doing').waitFor();
  assert.equal(await page.getByRole('button', { name: /^Calculate/ }).count(), 0, 'a total can be chosen in a locked view');
  assert.equal(await page.locator('[aria-haspopup=menu][aria-description^="Calculate"]').count(), 0);
  assert.equal(await page.getByRole('button', { name: 'New in Doing' }).count(), 1, 'the lock is on views, not on rows');
  assert.equal(await page.getByRole('button', { name: 'New group' }).count(), 1, 'the lock is on views, not on properties');
  await groupButton(page).click();
  assert.deepEqual(await page.getByRole('menuitem').allTextContents(), ['Expand all groups', 'Collapse all groups']);
  await page.keyboard.press('Escape');
  await actions(page, 'Doing').click();
  assert.deepEqual(await page.getByRole('menuitem').allTextContents(), ['Collapse all groups', 'Expand all groups'], 'a group can be hidden in a locked view');
  await page.keyboard.press('Escape');
  await fold(page, 'Doing').click();
  await eventuallyIs(() => foldedNow('sums'), ['doing'], 'folding is one’s own');
  await fold(page, 'Doing').click();
  await page.getByRole('tab', { name: 'All' }).click();
  await fold(page, 'Doing').waitFor({ state: 'detached' });
  assert.equal(await groupButton(page).count(), 0, 'a button that can do nothing');
  await api('DELETE', `/api/collections/${tasks.id}/lock`);

  const reader = { name: 'Rita Reader', email: 'rita@example.test', password: 'next-reader-test-1' };
  await api('POST', '/api/users', { ...reader, workspaces: [{ id: ws.id, role: 'viewer' }] });
  const readers = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US' });
  await (await signIn(readers, base, reader)).close();
  const reading = await newPage(readers);
  await reading.getByRole('tab', { name: 'Sums' }).click();
  await fold(reading, 'Doing').waitFor();
  assert.equal(await reading.locator('main').getByRole('button', { name: /^(New|Calculate)/ }).count(), 0, 'a reader is offered a change');
  await fold(reading, 'Doing').click();
  await eventuallyIs(async () => (await drawn(reading)())[1], 'Doing 1: ');

  // ---- A phone ----
  const phones = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-US', hasTouch: true, isMobile: true, deviceScaleFactor: process.env.NIGARI_SHOTS ? 2 : 1 });
  await (await signIn(phones, base, owner)).close();
  const phone = await newPage(phones);
  await phone.getByRole('button', { name: 'View: All' }).tap();
  await phone.getByRole('menuitemradio', { name: 'Sums' }).tap();
  await fold(phone, 'Doing').waitFor();
  for (const b of await phone.locator('main').getByRole('button', { name: /^(Rows of|New in|Group|New group)/ }).all()) {
    const box = await b.boundingBox();
    assert(box.height >= 44, `${await b.getAttribute('aria-label')}: ${box.height}px high`);
  }
  assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'the page scrolls sideways');
  await axe(phone, 'a phone');
  await shot(phone, 'phone');
  await phone.locator('main').getByRole('button', { description: 'Choose what is calculated' }).last().tap();
  await phone.getByRole('menuitem', { name: 'Hours: Average' }).tap();
  await shot(phone, 'phone-calculate');
  await phone.getByRole('menuitemradio', { name: 'Maximum' }).tap();
  await eventually(async () => (await viewNow('sums')).calcs.hours === 'max');
  await phone.getByText('Hours: Maximum 8').last().waitFor();
  await phone.getByRole('button', { name: 'New group' }).tap();
  const sheet = phone.getByRole('dialog', { name: 'New group' });
  await sheet.getByRole('textbox', { name: 'Name' }).fill('Paused');
  await axe(phone, 'a new group on a phone');
  await shot(phone, 'phone-new-group');
  await sheet.getByRole('button', { name: 'Cancel' }).tap();
  await sheet.waitFor({ state: 'detached' });
  // None for all: the way back stays.
  await api('PUT', `/api/collections/${tasks.id}`, { views: (await api('GET', `/api/collections/${tasks.id}`)).views.map((v) => (v.id === 'sums' ? { ...v, calcs: { check: 'none', hours: 'none', due: 'none', step: 'none' } } : v)) });
  await phone.getByRole('button', { name: 'Calculate', exact: true }).tap();
  await phone.getByRole('menuitem', { name: 'Hours: None' }).waitFor();

  assert.deepEqual(errors, []);
  console.log('ok — groups, their order, period, hiding and folding; every calculation; a row and a group made in place; the lock, a reader, the keyboard and a phone');
});
