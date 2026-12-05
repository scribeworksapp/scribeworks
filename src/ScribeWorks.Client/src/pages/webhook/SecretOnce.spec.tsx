import { expect, test } from '@playwright/experimental-ct-react';
import { SecretOnceStory } from './SecretOnceStory';

test('secret once: shows the secret and copies it', async ({ mount, page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const component = await mount(<SecretOnceStory />);

  await expect(component.getByTestId('secret-value')).toHaveText(
    'whsec_MfKQ9r1lN3Zx0vYc8pB2sH7tJ4eW6aGd',
  );
  await component.getByRole('button', { name: 'Copy' }).click();

  await expect(component.getByRole('button', { name: 'Copied' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    'whsec_MfKQ9r1lN3Zx0vYc8pB2sH7tJ4eW6aGd',
  );
});

test('secret once: Done calls onDone', async ({ mount, page }) => {
  const component = await mount(<SecretOnceStory />);

  await component.getByRole('button', { name: 'Done' }).click();

  expect(await page.evaluate(() => (window as unknown as { dones: number }).dones)).toBe(1);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`parity: W9 the secret shown once matches in ${scheme}`, async ({ mount, page }) => {
    await page.setViewportSize({ width: 700, height: 500 });
    await page.emulateMedia({ colorScheme: scheme });
    const component = await mount(<SecretOnceStory />);
    await expect(component.getByTestId('secret-value')).toBeVisible();
    await expect(component).toHaveScreenshot(`w9-the-secret-shown-once-${scheme}.png`);
  });
}
