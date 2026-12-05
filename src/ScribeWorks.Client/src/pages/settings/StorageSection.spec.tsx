import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import { readFileSync } from 'node:fs';
import { StorageSectionStory } from './StorageSectionStory';

// Read at run time: a static JSON import makes the client build (tsc) need src/contracts,
// which the Docker frontend stage doesn't copy.
const storage = JSON.parse(
  readFileSync(new URL('../../../../contracts/recordings/storage.json', import.meta.url), 'utf8'),
) as { audioLabel: string; recordings: number; freeLabel: string; retentionLabel: string };

const me = (isAdmin: boolean) => ({
  signedIn: true,
  name: 'Sam',
  email: 'sam@example.com',
  photoUrl: null,
  state: 'approved',
  isAdmin,
});

// Serves /api/me and the golden storage figures, and returns the paths asked for.
async function serve(page: Page, isAdmin: boolean) {
  const asked: string[] = [];
  await page.route('**/api/me', (route) => route.fulfill({ json: me(isAdmin) }));
  await page.route('**/api/storage', (route) => {
    asked.push('/api/storage');
    return route.fulfill({ json: storage });
  });
  return asked;
}

test('storage: shows use and retention', async ({ mount, page }) => {
  await serve(page, true);
  const component = await mount(<StorageSectionStory />);

  await expect(component.getByTestId('storage-audio')).toHaveText(storage.audioLabel);
  await expect(component.getByTestId('storage-recordings')).toHaveText(String(storage.recordings));
  await expect(component.getByTestId('storage-free')).toHaveText(storage.freeLabel);
  await expect(component.getByTestId('storage-retention')).toHaveText(storage.retentionLabel);
});

test('storage: hidden for non-admins', async ({ mount, page }) => {
  const asked = await serve(page, false);
  const component = await mount(<StorageSectionStory />);

  await expect(component.getByText('Loading storage')).toHaveCount(0);
  await expect(component.getByTestId('storage-audio')).toHaveCount(0);
  await expect(component.getByText(storage.retentionLabel)).toHaveCount(0);
  expect(asked).toEqual([]);
});
