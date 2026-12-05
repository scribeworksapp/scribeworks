import { expect, test } from '@playwright/experimental-ct-react';
import { SignInPage } from './SignInPage';

test('sign-in: Google button starts sign-in', async ({ mount, page }) => {
  await page.route('**/api/auth/options', (route) => route.fulfill({ json: { google: true } }));
  await page.route('**/api/auth/google**', (route) => route.fulfill({ status: 204 }));

  const component = await mount(<SignInPage />, {
    hooksConfig: { route: '/sign-in?returnTo=%2Frecordings' },
  });
  const request = page.waitForRequest('**/api/auth/google**');
  await component.getByRole('link', { name: 'Continue with Google' }).click();

  expect(new URL((await request).url()).search).toBe('?returnTo=%2Frecordings');
});

test('sign-in: Google off explains setup', async ({ mount, page }) => {
  await page.route('**/api/auth/options', (route) => route.fulfill({ json: { google: false } }));

  const component = await mount(<SignInPage />, { hooksConfig: { route: '/sign-in' } });

  await expect(component.getByRole('status')).toContainText('SCRIBEWORKS_GOOGLE_CLIENT_ID');
  await expect(component.getByRole('link', { name: 'Continue with Google' })).toHaveCount(0);
});

test('sign-in: an error from the server is shown', async ({ mount, page }) => {
  await page.route('**/api/auth/options', (route) => route.fulfill({ json: { google: true } }));

  const component = await mount(<SignInPage />, {
    hooksConfig: { route: '/sign-in?error=rejected' },
  });

  await expect(component.getByRole('alert')).toContainText('turned this account down');
});
