import { expect, test } from '@playwright/experimental-ct-react';
import { UsageSection } from './UsageSection';

test('usage placeholder: renders its root test id', async ({ mount, page }) => {
  await mount(<UsageSection />);
  await expect(page.getByTestId('usage-page')).toBeVisible();
});
