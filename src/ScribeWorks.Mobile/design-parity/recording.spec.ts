import { expect, test } from '@playwright/test';
import { countVisible } from './density';

// P4 (transcribing) shows 24 lines above the fold in the mock-up; the Feature's measure is at least ten.
test('p4 shows at least 10 transcript lines on first open', async ({ page }) => {
  await page.goto('/?screen=p4-recording-transcribing');

  await expect(page.getByTestId('phone')).toHaveAttribute('data-ready', 'yes');
  expect(await countVisible(page, 'transcript-line-')).toBeGreaterThanOrEqual(10);
});
