import { expect, test } from '@playwright/experimental-ct-react';
import { AiSettingsSection } from './AiSettingsSection';

test('ai settings placeholder: renders its root test id', async ({ mount, page }) => {
  await mount(<AiSettingsSection />);
  await expect(page.getByTestId('ai-settings')).toBeVisible();
});
