import { expect, test } from '@playwright/experimental-ct-react';
import type { UsageView } from '../../../api/usageTypes';
import { aiGolden } from '../../../test-support/aiGolden';
import { UsageSection } from './UsageSection';

// Same viewport and scale as the mock-up shots. Baselines come from CI's playwright-report artifact.
test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });

const admin = aiGolden<UsageView>('usage-admin');

test('Tables_ShouldHaveColumnHeaders', async ({ mount, page }) => {
  await page.route('**/api/settings/usage**', (r) => r.fulfill({ json: admin }));
  await mount(<UsageSection />);
  await expect(page.getByTestId('usage-by-task').getByRole('columnheader')).toHaveText([
    'Task',
    'Tokens',
    'Cost',
  ]);
  await expect(page.getByTestId('usage-by-person').getByRole('columnheader')).toHaveText([
    'Person',
    'Tokens',
    'Cost',
  ]);
  // One cell under each header: the recordings count sits under the name, not in a column of its own.
  await expect(
    page.getByTestId('usage-by-person').locator('tbody tr').first().locator('th, td'),
  ).toHaveCount(3);
});

test('Error_TryAgain_ShouldRefetchTheSameMonth', async ({ mount, page }) => {
  let calls = 0;
  await page.route('**/api/settings/usage**', (r) =>
    ++calls === 1
      ? r.fulfill({ status: 500, json: { error: 'boom' } })
      : r.fulfill({ json: admin }),
  );
  await mount(<UsageSection />);
  await page.getByTestId('usage-retry').click();
  await expect(page.getByTestId('usage-card')).toHaveCount(admin.cards.length);
  await expect(page.getByTestId('usage-error')).toHaveCount(0);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`w14-usage-admin (${scheme})`, async ({ mount, page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.route('**/api/settings/usage**', (r) => r.fulfill({ json: admin }));
    await mount(<UsageSection />);
    await expect(page.getByTestId('usage-by-person')).toBeVisible();
    await expect(page).toHaveScreenshot(`w14-usage-admin-${scheme}.png`, { fullPage: true });
  });
}
