import { expect, test } from '@playwright/test';
import { countVisible } from './density';

// P2 shows eight rows above the fold; the Feature's measure is at least seven.
test('p2 shows at least 7 rows above the fold', async ({ page }) => {
  await page.goto('/?screen=p2-recordings-scr1133');

  await expect(page.getByTestId('phone')).toHaveAttribute('data-ready', 'yes');
  expect(await countVisible(page, 'recording-row-')).toBeGreaterThanOrEqual(7);
});
