import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import { PendingPageStory } from '../PendingPageStory';
import { pushLive } from '../test-support/live';

test('pending: sign out', async ({ mount, page }) => {
  await page.route('**/api/me', (route) =>
    route.fulfill({
      json: {
        signedIn: true,
        name: 'Sam',
        email: 'sam@example.com',
        photoUrl: null,
        state: 'pending',
        isAdmin: false,
      },
    }),
  );
  await page.route('**/api/auth/sign-out', (route) => route.fulfill({ status: 204 }));

  const component = await mount(<PendingPageStory />, { hooksConfig: { route: '/pending' } });
  await expect(component.getByText("An admin hasn't approved this account yet")).toBeVisible();
  const request = page.waitForRequest('**/api/auth/sign-out');
  await component.getByRole('button', { name: 'Sign out' }).click();

  expect((await request).method()).toBe('POST');
  await expect(component.getByText('Sign-in page')).toBeVisible();
});

// Serves /api/me as pending on the first read and approved on every read after, and counts the reads.
async function serveMe(page: Page) {
  const reads: string[] = [];
  await page.route('**/api/me', (route) => {
    reads.push(reads.length === 0 ? 'pending' : 'approved');
    return route.fulfill({
      json: {
        signedIn: true,
        name: 'Sam',
        email: 'sam@example.com',
        photoUrl: null,
        state: reads.at(-1),
        isAdmin: false,
      },
    });
  });
  return reads;
}

test('PendingPage_WhenApprovedArrives_ShouldLeaveThePendingPage', async ({ mount, page }) => {
  const reads = await serveMe(page);
  const component = await mount(<PendingPageStory />, { hooksConfig: { route: '/pending' } });
  await expect(component.getByText("An admin hasn't approved this account yet")).toBeVisible();

  await pushLive(page, { type: 'accountChanged' });

  await expect(component.getByText('Home page')).toBeVisible();
  await expect(component.getByText('Waiting for approval')).toHaveCount(0);
  expect(reads).toEqual(['pending', 'approved']);
});

test('PendingPage_WhenUnrelatedEventArrives_ShouldNotReReadMe', async ({ mount, page }) => {
  const reads = await serveMe(page);
  const component = await mount(<PendingPageStory />, { hooksConfig: { route: '/pending' } });
  await expect(component.getByText("An admin hasn't approved this account yet")).toBeVisible();

  await pushLive(page, { type: 'devicesChanged' });
  await pushLive(page, { type: 'peopleChanged' });
  await pushLive(page, {
    type: 'recordingChanged',
    recordingId: '3f2b0000-0000-0000-0000-000000000001',
  });
  // The marker: accountChanged comes last, so any read the others caused would come before it.
  await pushLive(page, { type: 'accountChanged' });

  await expect(component.getByText('Home page')).toBeVisible();
  expect(reads).toEqual(['pending', 'approved']);
});
