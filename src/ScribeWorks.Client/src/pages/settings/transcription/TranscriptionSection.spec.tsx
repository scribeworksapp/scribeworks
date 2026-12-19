import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import { pushLive } from '../../../test-support/live';
import { TranscriptionSectionStory } from './TranscriptionSectionStory';

const calls = (page: Page) => page.evaluate(() => (window as unknown as { calls: string[] }).calls);

test('TranscriptionSection_Loads_ShowsHeadingAndBothCards', async ({ mount, page }) => {
  const component = await mount(<TranscriptionSectionStory />);

  await expect(component.getByRole('heading', { name: 'Transcription' })).toBeVisible();
  await expect(component.getByTestId('local-models-card')).toBeAttached();
  await expect(component.getByTestId('cloud-models-card')).toBeAttached();
  expect(await calls(page)).toEqual(['GET /api/admin/transcription']);
});

test('TranscriptionSection_TranscriptionChanged_ReadsTheViewAgain', async ({ mount, page }) => {
  const component = await mount(<TranscriptionSectionStory />);
  await expect(component.getByTestId('local-models-card')).toBeAttached();

  await pushLive(page, { type: 'transcriptionChanged' });

  await expect.poll(async () => (await calls(page)).length).toBe(2);
});
