import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import { readFileSync } from 'node:fs';
import { dropLive, goLive, pushLive } from '../../test-support/live';
import { PeopleSectionStory } from './PeopleSectionStory';

// Read at run time, like RecordingPage.spec: a static JSON import makes the client build (tsc) need
// src/contracts, which the Docker frontend stage doesn't copy.
const people = JSON.parse(
  readFileSync(new URL('../../../../contracts/identity/people.json', import.meta.url), 'utf8'),
) as { people: { id: string; status: string }[] };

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
  const rows = structuredClone(people.people) as Record<string, unknown>[];
  const posts: string[] = [];
  await page.route('**/api/me', (route) => route.fulfill({ json: me(isAdmin) }));
  await page.route('**/api/admin/people', (route) =>
    route.fulfill({ json: { ...people, people: rows } }),
  );
  await page.route('**/api/admin/people/*/*', (route) => {
    const [, , , , id, action] = new URL(route.request().url()).pathname.split('/');
    posts.push(`${action} ${id}`);
    rows.find((r) => r.id === id)!.status = action === 'approve' ? 'active' : 'disabled';
    return route.fulfill({ status: 204 });
  });
  return { posts, rows };
}

test('people: admin approves a pending person', async ({ mount, page }) => {
  const { posts } = await serve(page, true);
  const component = await mount(<PeopleSectionStory />);

  await component.getByRole('tab', { name: 'People' }).click();
  const alex = component.getByRole('row', { name: /Alex Chen/ });
  await expect(alex).toContainText('Waiting');
  await alex.getByRole('button', { name: 'Approve' }).click();

  await expect(alex).toContainText('Approved');
  expect(posts).toEqual([`approve ${people.people[0].id}`]);
});

test('people: reject asks first', async ({ mount, page }) => {
  const { posts } = await serve(page, true);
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
  expect(posts).toEqual([`reject ${people.people[0].id}`]);
});

test('people: hidden for non-admins', async ({ mount, page }) => {
  await serve(page, false);
  const component = await mount(<PeopleSectionStory />);

  await expect(component.getByRole('tab', { name: 'Phones' })).toBeVisible();
  await expect(component.getByRole('tab', { name: 'People' })).toHaveCount(0);
});

// A person who signed up in another tab or on another device.
const newcomer = {
  id: 'd4e6f8a0-2b3c-4d5e-8f60-9a1b3c5d7e92',
  name: 'Robin Okafor',
  email: 'robin@example.com',
  photoUrl: null,
  role: 'member',
  status: 'waiting',
  recordings: 0,
  joinedLabel: '5 Dec 2026, 11:52',
  isYou: false,
};

test('PeopleSection_WhenPeopleChangedArrives_ShouldShowTheNewPerson', async ({ mount, page }) => {
  const { rows } = await serve(page, true);
  const component = await mount(<PeopleSectionStory />);
  await component.getByRole('tab', { name: 'People' }).click();
  await expect(component.getByRole('row', { name: /Alex Chen/ })).toBeVisible();

  rows.push(newcomer);
  await pushLive(page, { type: 'peopleChanged' });

  await expect(component.getByRole('row', { name: /Robin Okafor/ })).toContainText('Waiting');
});

test('PeopleSection_WhenConnectionComesBack_ShouldReRead', async ({ mount, page }) => {
  const { rows } = await serve(page, true);
  const component = await mount(<PeopleSectionStory />);
  await component.getByRole('tab', { name: 'People' }).click();
  await expect(component.getByRole('row', { name: /Alex Chen/ })).toBeVisible();

  await dropLive(page);
  rows.push(newcomer);
  await goLive(page);

  await expect(component.getByRole('row', { name: /Robin Okafor/ })).toContainText('Waiting');
});

test('people: tab badge counts pending people and clears after approving them', async ({
  mount,
  page,
}) => {
  await serve(page, true);
  const component = await mount(<PeopleSectionStory />);
  const pending = people.people.filter((r) => r.status === 'waiting').length;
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
