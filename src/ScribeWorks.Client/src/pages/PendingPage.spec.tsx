import { expect, test } from '@playwright/experimental-ct-react';
import { PendingPageStory } from '../PendingPageStory';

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
