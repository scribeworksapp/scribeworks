import { expect, test } from '@playwright/experimental-ct-react';
import { PersonMenuStory } from './PersonMenuStory';

test('shell: person menu signs out', async ({ mount, page }) => {
  await page.route('**/api/me', (route) =>
    route.fulfill({
      json: {
        signedIn: true,
        name: 'Sam Rivera',
        email: 'sam@example.com',
        photoUrl: null,
        state: 'approved',
        isAdmin: false,
      },
    }),
  );
  await page.route('**/api/auth/sign-out', (route) => route.fulfill({ status: 204 }));

  const component = await mount(<PersonMenuStory />);
  await component.getByRole('button', { name: 'Sam Rivera' }).click();
  await expect(component.getByText('sam@example.com')).toBeVisible();
  const request = page.waitForRequest('**/api/auth/sign-out');
  await component.getByRole('menuitem', { name: 'Sign out' }).click();

  expect((await request).method()).toBe('POST');
  await expect(component.getByText('Sign-in page')).toBeVisible();
});
