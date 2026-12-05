import { expect, test } from '@playwright/experimental-ct-react';
import { SettingsPage } from './SettingsPage';

test('settings: three section tabs', async ({ mount }) => {
  const component = await mount(<SettingsPage />);

  await expect(component.getByRole('tab')).toHaveText(['Phones', 'People', 'Storage']);
  await expect(component.getByRole('tab', { name: 'Phones' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await component.getByRole('tab', { name: 'People' }).click();
  await expect(component.getByRole('tab', { name: 'People' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(component.getByRole('tabpanel')).toHaveText('People');
});
