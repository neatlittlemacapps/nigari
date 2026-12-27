import assert from 'node:assert/strict';
import { eventually, withFixture } from './fixture.mjs';

// A row under two rows is drawn under each of them, and nowhere else (#1558).
// Both copies had the row's id as their key, so React lost track of them when
// the order changed: going from an unsorted view to a sorted one left an old
// copy in the table until the page was reloaded. What is being typed in a copy
// stays when a row above it moves.
await withFixture(async ({ page, api, base, workspace }) => {
  page.setDefaultTimeout(15000);
  const db = await api('POST', '/api/pages', { title: 'Parts', type: 'collection', workspaceId: workspace.id });
  const path = `/api/collections/${db.id}`;
  await api('PUT', path, {
    schema: [
      { id: 'hours', name: 'Hours', type: 'number' },
      { id: 'parts', name: 'Parts', type: 'relation', relationCollection: db.id },
    ],
    views: [
      { id: 'hand', name: 'By hand', type: 'table', subItemProp: 'parts' },
      { id: 'hours', name: 'By hours', type: 'table', subItemProp: 'parts', sort: { property: 'hours', dir: 'desc' } },
    ],
  });
  const add = async (title, hours, parts = []) => (await api('POST', '/api/pages', { parentId: db.id, title, props: { hours, parts } })).id;
  const screw = await add('Screw', 1);
  const hinge = await add('Hinge', 3, [screw]);
  await add('Door', 5, [hinge]);
  const lid = await add('Lid', 8, [hinge]);
  await add('Box', 20, [screw]);

  const names = () => page.locator('.db-table tr[data-row-id]').evaluateAll((rows) => rows.map((r) => r.querySelector('.db-title-link')?.textContent ?? '(field)').join(' '));
  const shows = async (want, why) => {
    await eventually(async () => (await names()) === want).catch(() => {});
    assert.equal(await names(), want, why);
  };
  const open = (name) => page.locator('.collection-toolbar').getByText(name, { exact: true }).first().click();
  const byHand = 'Door Hinge Screw Lid Hinge Screw Box Screw';
  const byHours = 'Box Screw Lid Hinge Screw Door Hinge Screw';

  await page.goto(`${base}/p/${db.id}`);
  await shows(byHand, 'by hand: each part under every row that names it');
  // There and back, twice: a copy left behind stays from then on.
  for (let i = 0; i < 2; i++) {
    await open('By hours');
    await shows(byHours, 'sorted: a copy is left where it does not belong');
    await open('By hand');
    await shows(byHand, 'by hand again: a copy is left where it does not belong');
  }

  // Renaming one copy opens a field in that one alone, also when the copies
  // stand under the same row, drawn twice itself.
  await page.locator('.db-table tr[data-row-id] .db-title-link', { hasText: /^Screw$/ }).nth(1).click();
  await page.getByRole('textbox', { name: 'Row title' }).first().waitFor();
  assert.equal(await names(), 'Door Hinge Screw Lid Hinge (field) Box Screw', 'more than the copy pressed is a field');

  // Somebody else moves a row above the one being typed in: the field stays,
  // with what is in it, and nothing half-typed is saved.
  await page.keyboard.press('Escape');
  await shows('Door Hinge Screw Lid Hinge Screw Box Screw', 'Escape leaves the names');
  const title = page.getByRole('textbox', { name: 'Row title' });
  await page.locator('.db-table tr[data-row-id] .db-title-link', { hasText: /^Lid$/ }).click();
  await title.fill('Lid, half ty');
  const frame = await add('Frame', 2, [lid]);
  await shows('Door Hinge Screw Box Screw Frame (field) Hinge Screw', 'the row being renamed is under its new parent, and still a field');
  assert.equal(await title.inputValue(), 'Lid, half ty', 'what was typed is gone');
  await add('Shed', 2, [frame]);
  await shows('Door Hinge Screw Box Screw Shed Frame (field) Hinge Screw', 'a row two levels up moved, and the field stays');
  assert.equal(await title.inputValue(), 'Lid, half ty', 'what was typed is gone');
  assert.equal((await api('GET', `/api/pages/${lid}`)).title, 'Lid', 'a half-typed name was saved');
  await title.press('Escape');
});
