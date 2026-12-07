import { expect, test } from '@playwright/experimental-ct-react';
import { CleanupPill } from './CleanupPill';
import { loadCleanup } from './testLoad';

test('shows part progress', async ({ mount }) => {
  const component = await mount(<CleanupPill cleanup={loadCleanup('cleanup-running')} />);
  await expect(component).toContainText('Cleaning up 40%');
  await expect(component).toContainText('part 2 of 5');
});

test('shows the label when ready and nothing when not set up', async ({ mount }) => {
  const ready = await mount(<CleanupPill cleanup={loadCleanup('cleanup-ready')} />);
  await expect(ready).toHaveText('Cleaned · Light');
  await ready.unmount();
  const none = await mount(<CleanupPill cleanup={loadCleanup('cleanup-not-set-up')} />);
  await expect(none.getByTestId('cleanup-pill')).toHaveCount(0);
});

test('the pill is ok-green with a check icon', async ({ mount }) => {
  const ready = await mount(<CleanupPill cleanup={loadCleanup('cleanup-ready')} />);
  const pill = ready;
  await expect(pill.locator('svg')).toHaveCount(1);
  await expect(pill).toHaveCSS('color', 'rgb(24, 121, 78)');
  await expect(pill).toHaveCSS('background-color', 'rgb(227, 244, 234)');
});
