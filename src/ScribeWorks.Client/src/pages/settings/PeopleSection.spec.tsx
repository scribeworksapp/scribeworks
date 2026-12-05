import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import { readFileSync } from 'node:fs';
import { PeopleSectionStory } from './PeopleSectionStory';

// Read at run time, like RecordingPage.spec: a static JSON import makes the client build (tsc) need
// src/contracts, which the Docker frontend stage doesn't copy.
const people = JSON.parse(
  readFileSync(new URL('../../../../contracts/identity/people.json', import.meta.url), 'utf8'),
) as { rows: { id: string; state: string }[] };

const me = (isAdmin: boolean) => ({
  signedIn: true,
  name: 'Sam',
  email: 'sam@example.com',
  photoUrl: null,
  state: 'approved',
  isAdmin,
});

// Serves the golden list and records the posts; a post turns that person's state.
async function serve(page: Page, isAdmin: boolean) {
  const rows = structuredClone(people.rows) as Record<string, unknown>[];
  const posts: string[] = [];
  await page.route('**/api/me', (route) => route.fulfill({ json: me(isAdmin) }));
  await page.route('**/api/admin/people', (route) => route.fulfill({ json: { rows } }));
  await page.route('**/api/admin/people/*/*', (route) => {
    const [, , , , id, action] = new URL(route.request().url()).pathname.split('/');
    posts.push(`${action} ${id}`);
    rows.find((r) => r.id === id)!.state = action === 'approve' ? 'approved' : 'rejected';
    return route.fulfill({ status: 204 });
  });
  return posts;
}

test('people: admin approves a pending person', async ({ mount, page }) => {
  const posts = await serve(page, true);
  const component = await mount(<PeopleSectionStory />);

  await component.getByRole('tab', { name: 'People' }).click();
  const alex = component.getByRole('row', { name: /Alex Chen/ });
  await expect(alex).toContainText('Waiting');
  await alex.getByRole('button', { name: 'Approve' }).click();

  await expect(alex).toContainText('Approved');
  expect(posts).toEqual([`approve ${people.rows[0].id}`]);
});

test('people: reject asks first', async ({ mount, page }) => {
  const posts = await serve(page, true);
  const component = await mount(<PeopleSectionStory />);

  await component.getByRole('tab', { name: 'People' }).click();
  const alex = component.getByRole('row', { name: /Alex Chen/ });
  await alex.getByRole('button', { name: 'Reject' }).click();
  await expect(alex).toContainText('Reject Alex Chen?');
  expect(posts).toEqual([]);

  await alex.getByRole('button', { name: 'Cancel' }).click();
  await expect(alex).not.toContainText('Reject Alex Chen?');
  await alex.getByRole('button', { name: 'Reject' }).click();
  await alex.getByRole('button', { name: 'Yes, reject' }).click();

  await expect(alex).toContainText('Rejected');
  expect(posts).toEqual([`reject ${people.rows[0].id}`]);
});

test('people: hidden for non-admins', async ({ mount, page }) => {
  await serve(page, false);
  const component = await mount(<PeopleSectionStory />);

  await expect(component.getByRole('tab', { name: 'Phones' })).toBeVisible();
  await expect(component.getByRole('tab', { name: 'People' })).toHaveCount(0);
});

test('people: tab badge counts pending people and clears after approving them', async ({
  mount,
  page,
}) => {
  await serve(page, true);
  const component = await mount(<PeopleSectionStory />);
  const pending = people.rows.filter((r) => r.state === 'pending').length;
  const badge = component.getByTestId('people-pending-badge');

  await expect(badge).toHaveText(`${pending} pending`);
  await expect(component.getByRole('tab', { name: `People ${pending} pending` })).toBeVisible();
  await component.getByRole('tab', { name: /People/ }).click();
  await component
    .getByRole('row', { name: /Alex Chen/ })
    .getByRole('button', { name: 'Approve' })
    .click();

  await expect(component.getByRole('row', { name: /Alex Chen/ })).toContainText('Approved');
  await expect(badge).toHaveCount(0);
});

test('people: badge is there on first load, before any approve or reject', async ({
  mount,
  page,
}) => {
  await serve(page, true);
  const component = await mount(<PeopleSectionStory />);
  await component.getByRole('tab', { name: /People/ }).click();

  await expect(component.getByRole('row', { name: /Alex Chen/ })).toContainText('Waiting');
  await expect(component.getByTestId('people-pending-badge')).toBeVisible();
});
