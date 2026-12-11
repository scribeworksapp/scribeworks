import { expect, test } from '@playwright/experimental-ct-react';
import { BrandCheckboxStory } from './BrandCheckboxStory';

for (const scheme of ['light', 'dark'] as const) {
  test(`brand checkbox matches mock-up in ${scheme}`, async ({ mount, page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await mount(<BrandCheckboxStory />);
    const sample = page.getByTestId('brand-checkbox-sample');
    await expect(sample).toBeVisible();
    await expect(sample).toHaveScreenshot(`brand-checkbox-${scheme}.png`);
  });
}

test('brand checkbox keeps a focus ring', async ({ mount, page }) => {
  await mount(<BrandCheckboxStory />);
  await page.getByRole('checkbox', { name: 'Empty', exact: true }).focus();
  await expect(page.getByTestId('brand-checkbox-sample')).toHaveScreenshot(
    'brand-checkbox-focus-light.png',
  );
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.getByRole('checkbox', { name: 'Empty', exact: true }).focus();
  await expect(page.getByTestId('brand-checkbox-sample')).toHaveScreenshot(
    'brand-checkbox-focus-dark.png',
  );
});
