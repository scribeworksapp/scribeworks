import { expect, test } from '@playwright/experimental-ct-react';
import { ShellStory } from './ShellStory';

const me = {
  signedIn: true,
  name: 'Joel',
  email: 'joel@example.com',
  photoUrl: null,
  state: 'approved',
  isAdmin: true,
};

for (const scheme of ['light', 'dark'] as const) {
  test(`shell: top bar in ${scheme}`, async ({ mount, page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.route('**/api/me', (route) => route.fulfill({ json: me }));

    const component = await mount(<ShellStory />);

    await expect(component.getByRole('link', { name: 'Recordings' })).toBeVisible();
    await expect(component.getByRole('link', { name: 'Settings' })).toBeVisible();
    await expect(component.getByTestId('who')).toHaveText('Joel');
    await expect(component.getByRole('img', { name: 'ScribeWorks' })).toBeVisible();
    await expect(component.locator('header')).toHaveScreenshot(`shell-top-bar-${scheme}.png`);
  });
}
