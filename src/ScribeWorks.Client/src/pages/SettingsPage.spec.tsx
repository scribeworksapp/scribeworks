import { expect, test } from '@playwright/experimental-ct-react';
import { SettingsPage } from './SettingsPage';
import { SettingsPageStory } from './SettingsPageStory';

test('settings: five section tabs', async ({ mount }) => {
  const component = await mount(<SettingsPage />);

  await expect(component.getByRole('tab')).toHaveText([
    'Phones',
    'Summaries',
    'Summary templates',
    'People',
    'Storage',
  ]);
  await expect(component.getByRole('tab', { name: 'Phones' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await component.getByRole('tab', { name: 'People' }).click();
  await expect(component.getByRole('tab', { name: 'People' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
});

test('settings: /settings/summaries opens the Summaries section', async ({ mount }) => {
  const component = await mount(<SettingsPageStory />, {
    hooksConfig: { route: '/settings/summaries' },
  });

  await expect(component.getByRole('tab', { name: 'Summaries' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(component.getByTestId('settings-summaries')).toBeAttached();
});

test('settings: /settings/summary-templates opens the Summary templates section', async ({
  mount,
}) => {
  const component = await mount(<SettingsPageStory />, {
    hooksConfig: { route: '/settings/summary-templates' },
  });

  await expect(component.getByRole('tab', { name: 'Summary templates' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(component.getByTestId('settings-summary-templates')).toBeAttached();
});
