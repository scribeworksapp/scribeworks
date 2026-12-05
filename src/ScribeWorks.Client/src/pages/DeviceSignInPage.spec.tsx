import { expect, test } from '@playwright/experimental-ct-react';
import { DeviceSignInPageStory } from './DeviceSignInPageStory';

const query = 'challenge=E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM&state=Zm9vYmFyYmF6cXV4';

test('device sign-in: confirm opens the app', async ({ mount, page }) => {
  const component = await mount(<DeviceSignInPageStory />, {
    hooksConfig: { route: `/device-sign-in?${query}&device=Pixel%209` },
  });

  await expect(component.getByRole('heading')).toHaveText('Sign in Pixel 9 to ScribeWorks?');
  await expect(component.getByText("You're signing in as sam@example.com.")).toBeVisible();
  await component.getByRole('button', { name: 'Confirm' }).click();

  const openApp = component.getByRole('link', { name: 'Open ScribeWorks' });
  await expect(openApp).toHaveAttribute('href', /^scribeworks:\/\/signed-in\?code=/);
  const calls = await page.evaluate(() => (window as unknown as { calls: string[] }).calls);
  expect(calls).toContain('POST /api/auth/device-sessions/codes');
});

test('device sign-in: incomplete link explains', async ({ mount, page }) => {
  const component = await mount(<DeviceSignInPageStory />, {
    hooksConfig: { route: '/device-sign-in?state=abc' },
  });

  await expect(component.getByRole('alert')).toContainText('This link is incomplete');
  await expect(component.getByRole('button', { name: 'Confirm' })).toHaveCount(0);
  const calls = await page.evaluate(() => (window as unknown as { calls: string[] }).calls);
  expect(calls).not.toContain('POST /api/auth/device-sessions/codes');
});

test('device sign-in: mint failure shows error', async ({ mount }) => {
  const component = await mount(<DeviceSignInPageStory mintFails />, {
    hooksConfig: { route: `/device-sign-in?${query}&device=Pixel%209` },
  });

  await component.getByRole('button', { name: 'Confirm' }).click();

  await expect(component.getByRole('alert')).toHaveText('That sign-in request has expired.');
  await expect(component.getByRole('link', { name: 'Open ScribeWorks' })).toHaveCount(0);
  await expect(component.getByRole('button', { name: 'Confirm' })).toBeEnabled();
});
