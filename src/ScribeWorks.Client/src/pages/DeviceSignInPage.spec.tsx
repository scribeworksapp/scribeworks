import { expect, test } from '@playwright/experimental-ct-react';
import { DeviceSignInPageStory } from './DeviceSignInPageStory';

const query = 'challenge=E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM&state=Zm9vYmFyYmF6cXV4';

test('device sign-in: confirm opens the app', async ({ mount, page }) => {
  const component = await mount(<DeviceSignInPageStory />, {
    hooksConfig: { route: `/device-sign-in?${query}&device=Pixel%209` },
  });

  await expect(component.getByRole('heading')).toHaveText('Sign in to ScribeWorks on Pixel 9?');
  await expect(component.getByTestId('device-sign-in-account')).toHaveText(
    "You're signing in as Sam Rivera (sam@example.com).",
  );
  await component.getByRole('button', { name: 'Continue' }).click();

  const openApp = component.getByRole('link', { name: 'Open the app' });
  await expect(openApp).toBeVisible({ timeout: 5000 });
  await expect(openApp).toHaveAttribute('href', /^scribeworks:\/\/signed-in\?code=/);
  const calls = await page.evaluate(() => (window as unknown as { calls: string[] }).calls);
  expect(calls).toContain('POST /api/auth/device-sessions/codes');
});

test('device sign-in: incomplete link explains', async ({ mount, page }) => {
  const component = await mount(<DeviceSignInPageStory />, {
    hooksConfig: { route: '/device-sign-in?state=abc' },
  });

  await expect(component.getByRole('alert')).toContainText('This link is incomplete');
  await expect(component.getByRole('button', { name: 'Continue' })).toHaveCount(0);
  const calls = await page.evaluate(() => (window as unknown as { calls: string[] }).calls);
  expect(calls).not.toContain('POST /api/auth/device-sessions/codes');
});

test('device sign-in: mint failure shows error', async ({ mount }) => {
  const component = await mount(<DeviceSignInPageStory mintFails />, {
    hooksConfig: { route: `/device-sign-in?${query}&device=Pixel%209` },
  });

  await component.getByRole('button', { name: 'Continue' }).click();

  await expect(component.getByRole('alert')).toHaveText('That sign-in request has expired.');
  await expect(component.getByRole('link', { name: 'Open the app' })).toHaveCount(0);
  await expect(component.getByRole('button', { name: 'Continue' })).toBeEnabled();
});

test('device sign-in: Use another account signs out and returns here', async ({ mount, page }) => {
  const route = `/device-sign-in?${query}&device=Pixel%209`;
  const component = await mount(<DeviceSignInPageStory />, { hooksConfig: { route } });

  await component.getByRole('button', { name: 'Use another account' }).click();

  const standIn = page.getByTestId('sign-in-stand-in');
  await expect(standIn).toContainText('/sign-in');
  const returnTo = `/device-sign-in?${query}&device=Pixel%209`;
  await expect(standIn).toHaveText(`/sign-in?returnTo=${encodeURIComponent(returnTo)}`);
  const calls = await page.evaluate(() => (window as unknown as { calls: string[] }).calls);
  expect(calls).toContain('POST /api/auth/sign-out');
});

test('device sign-in: Cancel hands back to the app as cancelled', async ({ mount, page }) => {
  const component = await mount(<DeviceSignInPageStory />, {
    hooksConfig: { route: `/device-sign-in?${query}&device=Pixel%209` },
  });

  const origin = await page.evaluate(() => window.location.origin);
  await expect(component.getByRole('link', { name: 'Cancel' })).toHaveAttribute(
    'href',
    `scribeworks://signed-in?error=cancelled&state=Zm9vYmFyYmF6cXV4&iss=${encodeURIComponent(origin)}`,
  );
});

test('device sign-in: Open the app appears at 2 seconds when the page is still visible', async ({
  mount,
  page,
}) => {
  await page.clock.install({ time: new Date('2030-01-01T00:00:00Z') });
  const component = await mount(<DeviceSignInPageStory />, {
    hooksConfig: { route: `/device-sign-in?${query}&device=Pixel%209` },
  });

  await page.clock.pauseAt(new Date('2030-01-02T00:00:00Z'));
  await component.getByRole('button', { name: 'Continue' }).click();
  await expect(component.getByRole('button', { name: 'Continue' })).toHaveCount(0);
  await page.clock.runFor(1999);
  await expect(component.getByRole('link', { name: 'Open the app' })).toHaveCount(0);
  await page.clock.runFor(1);
  await expect(component.getByRole('link', { name: 'Open the app' })).toHaveAttribute(
    'href',
    'scribeworks://signed-in?code=Qm1x9v2LkT0aRz5nYwHc3dEoPuJ7sXgA&state=Zm9vYmFyYmF6cXV4&iss=https%3A%2F%2Fscribe.example.com',
  );
});

test('device sign-in: Open the app stays away when the page is hidden (the app took over)', async ({
  mount,
  page,
}) => {
  await page.clock.install();
  const component = await mount(<DeviceSignInPageStory />, {
    hooksConfig: { route: `/device-sign-in?${query}&device=Pixel%209` },
  });
  await page.evaluate(() =>
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }),
  );

  await component.getByRole('button', { name: 'Continue' }).click();
  await expect(component.getByRole('button', { name: 'Continue' })).toHaveCount(0);
  await page.clock.runFor(3000);
  await expect(component.getByRole('link', { name: 'Open the app' })).toHaveCount(0);
});

test('device sign-in: a malformed state is an incomplete link', async ({ mount }) => {
  const component = await mount(<DeviceSignInPageStory />, {
    hooksConfig: { route: '/device-sign-in?challenge=abc&state=short%26x&device=Pixel%209' },
  });

  await expect(component.getByRole('alert')).toContainText('This link is incomplete');
  await expect(component.getByRole('link', { name: 'Cancel' })).toHaveCount(0);
});

test('device sign-in: a failed sign-out says so and can be retried', async ({ mount }) => {
  const component = await mount(<DeviceSignInPageStory signOutFails />, {
    hooksConfig: { route: `/device-sign-in?${query}&device=Pixel%209` },
  });

  await component.getByRole('button', { name: 'Use another account' }).click();
  await expect(component.getByRole('alert')).toHaveText("Couldn't sign you out. Try again.");
  await expect(component.getByRole('button', { name: 'Use another account' })).toBeEnabled();
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`device sign-in: screenshot ${colorScheme}`, async ({ mount, page }) => {
    await page.emulateMedia({ colorScheme });
    const component = await mount(<DeviceSignInPageStory />, {
      hooksConfig: { route: `/device-sign-in?${query}&device=Pixel%208` },
    });
    await expect(component.getByTestId('device-sign-in-account')).toBeVisible();
    await expect(component).toHaveScreenshot(`device-sign-in-${colorScheme}.png`);
  });
}

test('device sign-in: confirm page names the proxy', async ({ mount }) => {
  const component = await mount(<DeviceSignInPageStory proxy />, {
    hooksConfig: { route: `/device-sign-in?${query}&device=Pixel%209` },
  });

  await expect(component).toContainText("You're signing in through Acme sign-in");
  await expect(component).not.toContainText('Google');
});
