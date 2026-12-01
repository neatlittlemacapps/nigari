import assert from 'node:assert/strict';
import { eventually, withFixture } from './fixture.mjs';

// Six small things the owner saw in a database and in a document holding one
// (2026-11-24 to 26), one spec so each stays fixed:
//
// - #1000: inside a document the editor's own table rules laid an embedded
//   database out in equal, fixed columns, 88px each: labels, dates and "Add
//   person" were cut off or broke over two lines. It sizes its columns as the
//   database's own page does, with Name at its 200px floor.
// - #1001: the leading checkbox column is headed by its property's name, not
//   by a box icon smaller than the boxes under it.
// - #1007: a filled date reads like the other values (its text, not the
//   browser's date control), the same size and on the same left edge, on a
//   phone too, where every input is 16px.
// - #999: a database block's handle is level with its title.
// - #532: a document that ends with a database does not open with it chosen.
// - #1002: a chosen database is tinted all over, its toolbar included.

await withFixture(async ({ page, api, base, workspace }) => {
  page.setDefaultTimeout(15000);
  const db = await api('POST', '/api/pages', { title: 'Tasks', type: 'collection', workspaceId: workspace.id });
  await api('PUT', `/api/collections/${db.id}`, {
    schema: [
      { id: 'done', name: 'Done', type: 'checkbox' },
      { id: 'stage', name: 'Stage', type: 'select', options: [{ id: 'w', name: 'Waiting for review by the security team', color: '#337ea9' }] },
      { id: 'due', name: 'Due', type: 'date' },
      { id: 'note', name: 'Note', type: 'text' },
      { id: 'owner', name: 'Owner', type: 'person' },
      { id: 'n1', name: 'One', type: 'text' },
      { id: 'n2', name: 'Two', type: 'text' },
      { id: 'n3', name: 'Three', type: 'text' },
    ],
    views: [{ id: 'table', name: 'Table', type: 'table' }],
  });
  const row = await api('POST', '/api/pages', {
    parentId: db.id,
    title: 'Rewrite the onboarding flow',
    props: { stage: 'w', due: '2026-08-20', note: 'A note' },
  });
  const para = (id, text) => ({ id, type: 'paragraph', props: {}, content: [{ type: 'text', text, styles: {} }], children: [] });
  const doc = await api('POST', '/api/pages', { title: 'Ends with a database', workspaceId: workspace.id });
  await api('PATCH', `/api/pages/${doc.id}`, {
    content: [para('p1', 'Text above the database.'), { id: 'db1', type: 'database', props: { collectionId: db.id }, content: [], children: [] }],
  });

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${base}/p/${doc.id}`);
  const embed = page.locator('.bn-db-embed');
  const cell = (prop) => embed.locator(`tr[data-row-id="${row.id}"] td[data-prop-id="${prop}"]`);
  await cell('stage').waitFor();

  // #532: nothing is chosen when the page opens, and the content settles.
  for (let i = 0; i < 4; i++) {
    assert.equal(await page.locator('.ProseMirror-selectednode').count(), 0, 'the database must not open chosen');
    await page.waitForTimeout(250);
  }

  // #1000: the label is whole, the empty person cell one line, Name at its floor.
  const chip = cell('stage').locator('.prop-chip');
  assert.equal(await chip.evaluate((el) => el.scrollWidth <= el.clientWidth), true, 'the label must not be cut off');
  const owner = cell('owner');
  const lines = await owner.locator('.prop-empty').evaluate((el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)));
  assert.equal(lines, 1, '"Add person" must stay on one line');
  const nameWidth = await embed.locator('th.db-title-col').evaluate((el) => el.getBoundingClientRect().width);
  assert(nameWidth >= 200, `Name must keep its 200px floor in a document, got ${nameWidth}`);

  // #1001: the checkbox column is headed by its name.
  const lead = embed.locator('thead th.db-check-col');
  assert.equal((await lead.innerText()).trim().toLowerCase(), 'done', 'the checkbox column must show its name');
  const [headX, boxX] = await Promise.all([
    lead.locator('.th-label').evaluate((el) => el.getBoundingClientRect().left),
    embed.locator(`tr[data-row-id="${row.id}"] td.db-check-col .ui-checkbox-box`).evaluate((el) => el.getBoundingClientRect().left),
  ]);
  assert(Math.abs(headX - boxX) <= 1, `the boxes must start where the name does: ${headX} vs ${boxX}`);
  // Its name sits on the line of the other headings, not in its middle: the
  // same vertical alignment as Name's heading (a one-line heading row would
  // not show the difference, so the style is compared).
  const align = (loc) => loc.evaluate((el) => getComputedStyle(el).verticalAlign);
  assert.equal(await align(lead), await align(embed.locator('th.db-title-col')), "the name must sit on the headings' line");

  // #999: the handle is level with the title.
  const title = embed.locator('.bn-db-title');
  const tb = await title.boundingBox();
  await page.mouse.move(tb.x + 200, tb.y + tb.height / 2);
  const handle = page.locator('.bn-side-menu [draggable="true"]');
  await handle.waitFor();
  const hb = await handle.boundingBox();
  const off = Math.abs(hb.y + hb.height / 2 - (tb.y + tb.height / 2));
  assert(off <= 2, `the handle must be level with the title, ${off}px off`);

  // #1002: a chosen database is tinted all over: its sticky toolbar used to
  // keep the plain page colour and cut a band across the tint.
  await page.getByText('Text above the database.').click();
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowDown');
  await page.locator('.ProseMirror-selectednode').waitFor();
  const toolbarTint = await embed.locator('.collection-toolbar').evaluate((el) => getComputedStyle(el).backgroundImage);
  assert.notEqual(toolbarTint, 'none', 'the chosen database\'s toolbar must take the tint');

  // #1007: on a phone the date is its text, as large as a text value and on
  // its left edge; a click opens the date input.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${base}/p/${row.id}`);
  const field = (name) => page.locator('.row-prop', { has: page.locator('.row-prop-label', { hasText: name }) }).locator('.row-prop-value');
  const date = field('Due').locator('.prop-date');
  await date.waitFor();
  assert.equal(await field('Due').locator('input[type="date"]').count(), 0, 'a filled date must not be a date input until clicked');
  // Measured against "Add person", a value drawn as text in the same column.
  const other = field('Owner').locator('.prop-empty');
  const look = (el) => el.evaluate((e) => ({ size: getComputedStyle(e).fontSize, left: Math.round(e.getBoundingClientRect().left) }));
  const [d, o] = [await look(date), await look(other)];
  assert.equal(d.size, o.size, `the date must be the values' size: ${d.size} vs ${o.size}`);
  assert(Math.abs(d.left - o.left) <= 2, `the date must start on the values' left edge: ${d.left} vs ${o.left}`);
  await field('Due').getByRole('button', { name: /^Due: / }).click();
  await field('Due').locator('input[type="date"]').waitFor();
  await eventually(async () => (await field('Due').locator('input[type="date"]').inputValue()) === '2026-08-20');

  console.log('Table polish: whole labels and one-line cells in a document, the checkbox column named, a date reads as text, the handle level, nothing chosen on load.');
});
