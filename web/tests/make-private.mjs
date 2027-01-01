import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { eventually, withFixture } from './fixture.mjs';

// Who is offered the padlock (#1693). A member could make a colleague's page
// private and lost it with that press: a private page is open to its owner and
// the workspace's admins only. They are the ones who have the button now, in
// the top bar and, on a narrow screen, in the ⋯ menu.

await withFixture(async ({ context, api, base, workspace }) => {
  const password = randomUUID();
  await api('POST', '/api/users', { name: 'Mem Ber', email: 'member@example.test', password, workspaces: [{ id: workspace.id, role: 'member' }] });
  const theirs = await context.browser().newContext({ viewport: { width: 1200, height: 900 }, locale: 'en-US' });
  assert.ok((await theirs.request.fetch(`${base}/api/login`, { method: 'POST', data: { email: 'member@example.test', password } })).ok());
  const create = async (from, title) => (await from.request.post(`${base}/api/pages`, { data: { title, workspaceId: workspace.id } })).json();
  const admins = await create(context, 'The admin’s page');
  const members = await create(theirs, 'The member’s page');

  /** Whether the padlock is there, on a wide screen and on a narrow one. */
  const offered = async (from, doc) => {
    const page = await from.newPage();
    await page.setViewportSize({ width: 1200, height: 900 });
    await page.goto(`${base}/p/${doc.id}`);
    await page.getByRole('button', { name: 'Favorite', exact: true }).waitFor();
    const wide = await page.getByRole('button', { name: 'Private', exact: true }).isVisible();
    // The padlock steps into the menu beside Share to web, which waits for it.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'More actions', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Share to web (read-only link)' }).waitFor();
    const narrow = await page.getByRole('menuitem', { name: 'Make it private' }).isVisible();
    await page.close();
    return { wide, narrow };
  };
  assert.deepEqual(await offered(theirs, admins), { wide: false, narrow: false }, 'a member on a colleague’s page');
  assert.deepEqual(await offered(theirs, members), { wide: true, narrow: true }, 'a member on their own page');
  assert.deepEqual(await offered(context, members), { wide: true, narrow: true }, 'an admin on a member’s page');

  const page = await theirs.newPage();
  await page.goto(`${base}/p/${members.id}`);
  await page.getByRole('button', { name: 'Private', exact: true }).click();
  await eventually(async () => (await (await theirs.request.get(`${base}/api/pages/${members.id}`)).json()).visibility === 'private');

  console.log('Padlock: a page’s owner and the admins have it, a colleague does not, wide and narrow.');
});
