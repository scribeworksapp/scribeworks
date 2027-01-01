import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import { BackupsSectionStory } from './BackupsSectionStory';

const calls = (page: Page) => page.evaluate(() => (window as unknown as { calls: string[] }).calls);

test('BackupsSection_Loads_ShowsTheStatus', async ({ mount, page }) => {
  const component = await mount(<BackupsSectionStory />);

  await expect(component.getByRole('heading', { name: 'Backups', exact: true })).toBeVisible();
  await expect(
    component.getByText("Encrypted copies of this server's data, kept somewhere else."),
  ).toBeVisible();
  await expect(component.getByText('Healthy', { exact: true })).toBeVisible();
  await expect(
    component.getByText('Last backup 1 Jan 2027, 02:00 UTC. Next one 2 Jan 2027, 02:00 UTC.', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(component.getByRole('alert')).toHaveCount(0);
  expect(await calls(page)).toEqual(['GET /api/admin/backups']);
});

test('BackupsSection_ReadFails_ShowsTheError', async ({ mount }) => {
  const component = await mount(
    <BackupsSectionStory routes={{ 'GET /api/admin/backups': { status: 500 } }} />,
  );

  await expect(component.getByRole('alert')).toHaveText("Couldn't load this. Try again.");
  await expect(component.getByTestId('backups-status')).toHaveCount(0);
});
