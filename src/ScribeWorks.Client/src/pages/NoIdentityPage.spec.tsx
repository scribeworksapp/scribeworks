import { expect, test } from '@playwright/experimental-ct-react';
import { NoIdentityPageStory } from './NoIdentityPageStory';

test('no identity: names the proxy and has no sign-in button', async ({ mount }) => {
  const component = await mount(<NoIdentityPageStory />);

  await expect(component.getByRole('heading')).toHaveText('No sign-in arrived from Acme sign-in');
  await expect(component).toContainText("the proxy isn't sending the sign-in header");
  await expect(component.getByRole('link')).toHaveCount(0);
  await expect(component.getByRole('button')).toHaveCount(1);
});

test('no identity: try again reloads', async ({ mount, page }) => {
  const component = await mount(<NoIdentityPageStory />);
  const reloaded = page.waitForEvent('framenavigated');

  await component.getByRole('button', { name: 'Try again' }).click();

  await reloaded;
});

test('no identity: a disabled account says so', async ({ mount }) => {
  const component = await mount(<NoIdentityPageStory refused="account_disabled" />);

  await expect(component).toContainText('Your account is turned off. Ask an admin.');
  await expect(component).not.toContainText('No sign-in arrived');
});

for (const scheme of ['light', 'dark'] as const) {
  test(`no identity: page (${scheme})`, async ({ mount, page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    const component = await mount(<NoIdentityPageStory />);
    await expect(component.getByRole('heading')).toBeVisible();
    await expect(component).toHaveScreenshot(`no-identity-${scheme}.png`);
  });
}
