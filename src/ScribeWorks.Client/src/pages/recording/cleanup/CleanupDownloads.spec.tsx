import { expect, test } from '@playwright/experimental-ct-react';
import { CleanupPiecesStory } from './CleanupPiecesStory';
import { golden } from './golden';

test('offers clean rows only when there is clean text', async ({ mount }) => {
  const withClean = await mount(
    <CleanupPiecesStory part="downloads-menu" cleanup={golden('ready')} />,
  );
  await expect(withClean.getByRole('menuitem')).toHaveText([
    'Clean .txt',
    'Clean .md',
    'Clean .srt',
    'Clean .vtt',
    'Raw .txt',
    'Raw .srt',
    'Raw .vtt',
  ]);
  await expect(withClean.getByRole('menuitem', { name: 'Clean .md' })).toHaveAttribute(
    'href',
    '/api/recordings/rec-1/transcript?format=md&version=clean',
  );
  await withClean.unmount();
  const without = await mount(
    <CleanupPiecesStory part="downloads-menu" cleanup={golden('none')} />,
  );
  await expect(without.getByRole('menuitem')).toHaveText(['Raw .txt', 'Raw .srt', 'Raw .vtt']);
});

test('the card variant lists Clean and Raw links', async ({ mount }) => {
  const c = await mount(<CleanupPiecesStory part="downloads-card" cleanup={golden('ready')} />);
  await expect(c.getByText('Clean', { exact: true })).toBeVisible();
  await expect(c.getByText('Raw', { exact: true })).toBeVisible();
  await expect(c.getByRole('link')).toHaveCount(7);
});
