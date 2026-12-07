import { expect, test } from '@playwright/experimental-ct-react';
import { AddProviderDialog } from './AddProviderDialog';

test('add provider placeholder: Cancel calls onClose', async ({ mount, page }) => {
  let closed = 0;
  await mount(<AddProviderDialog onSaved={() => undefined} onClose={() => (closed += 1)} />);
  await expect(page.getByTestId('add-provider')).toBeVisible();
  await page.getByTestId('add-provider-cancel').click();
  expect(closed).toBe(1);
});
