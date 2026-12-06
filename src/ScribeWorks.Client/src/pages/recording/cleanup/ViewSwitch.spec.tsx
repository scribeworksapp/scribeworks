import { expect, test } from '@playwright/experimental-ct-react';
import { loadCleanup } from './testLoad';
import { ViewSwitch } from './ViewSwitch';

test('Clean and Changes are disabled while running', async ({ mount }) => {
  const component = await mount(
    <ViewSwitch view="raw" onChange={() => undefined} cleanup={loadCleanup('cleanup-running')} />,
  );
  await expect(component.getByRole('button', { name: 'Clean' })).toBeDisabled();
  await expect(component.getByRole('button', { name: 'Changes' })).toBeDisabled();
  await expect(component.getByRole('button', { name: 'Raw' })).toBeEnabled();
});

test('all three are enabled when the clean text is ready', async ({ mount }) => {
  const picked: string[] = [];
  const component = await mount(
    <ViewSwitch
      view="clean"
      onChange={(v) => picked.push(v)}
      cleanup={loadCleanup('cleanup-ready')}
    />,
  );
  await expect(component.getByRole('button', { name: 'Clean' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await component.getByRole('button', { name: 'Changes' }).click();
  expect(picked).toEqual(['changes']);
});
