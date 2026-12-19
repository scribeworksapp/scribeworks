import { expect, test } from '@playwright/experimental-ct-react';
import type { UsageView } from '../../../api/usageTypes';
import { aiGolden } from '../../../test-support/aiGolden';
import { UsageSection } from './UsageSection';

// Same viewport and scale as the mock-up shots. Baselines come from CI's playwright-report artifact.
test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });

const admin = aiGolden<UsageView>('usage-admin');

// The admin view with the server's transcription rows: one cloud model, one that ran on this server.
const withTranscription: UsageView = {
  ...admin,
  byTask: [
    { ...admin.byTask[0]!, callsLabel: '38', audioLabel: null },
    {
      label: 'Transcription',
      detail: 'gpt-transcribe',
      where: 'cloud',
      tokensLabel: '—',
      costLabel: '$0.46',
      callsLabel: '412',
      audioLabel: '1 h 42 min',
    },
    {
      label: 'Transcription',
      detail: 'Whisper large-v3-turbo, on this server',
      where: 'local',
      tokensLabel: '—',
      costLabel: '—',
      callsLabel: '9',
      audioLabel: '6 h 05 min',
    },
    ...admin.byTask.slice(1),
  ],
  byPerson: admin.byPerson.map((p, i) => ({
    ...p,
    callsLabel: i === 0 ? '221' : '200',
    audioLabel: i === 0 ? '4 h 12 min' : '3 h 35 min',
  })),
};

test('Tables_ShouldHaveColumnHeaders', async ({ mount, page }) => {
  await page.route('**/api/settings/usage**', (r) => r.fulfill({ json: admin }));
  await mount(<UsageSection />);
  await expect(page.getByTestId('usage-by-task').getByRole('columnheader')).toHaveText([
    'Task',
    'Tokens',
    'Calls',
    'Audio',
    'Cost',
  ]);
  await expect(page.getByTestId('usage-by-person').getByRole('columnheader')).toHaveText([
    'Person',
    'Tokens',
    'Calls',
    'Audio',
    'Cost',
  ]);
  // One cell under each header: the recordings count sits under the name, not in a column of its own.
  await expect(
    page.getByTestId('usage-by-person').locator('tbody tr').first().locator('th, td'),
  ).toHaveCount(5);
});

test('Transcription_ShouldShowCallsAndAudioAndDashesWhereThereIsNone', async ({ mount, page }) => {
  await page.route('**/api/settings/usage**', (r) => r.fulfill({ json: withTranscription }));
  await mount(<UsageSection />);
  const rows = page.getByTestId('usage-by-task').locator('tbody tr');
  await expect(rows).toHaveCount(5);
  await expect(rows.nth(1)).toContainText('gpt-transcribe');
  await expect(rows.nth(1)).toContainText('412');
  await expect(rows.nth(1)).toContainText('1 h 42 min');
  await expect(rows.nth(2)).toContainText('Whisper large-v3-turbo, on this server');
  await expect(rows.nth(0)).toContainText('38');
  await expect(rows.nth(3)).toContainText('—');
});

test('Tables_At360_ShouldNotWidenThePage', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.route('**/api/settings/usage**', (r) => r.fulfill({ json: withTranscription }));
  await mount(<UsageSection />);
  await expect(page.getByTestId('usage-by-person')).toBeVisible();
  const widths = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    document.documentElement.clientWidth,
  ]);
  expect(widths[0]).toBeLessThanOrEqual(widths[1]!);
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
  test(`w8-settings-usage (${scheme})`, async ({ mount, page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.route('**/api/settings/usage**', (r) => r.fulfill({ json: withTranscription }));
    await mount(<UsageSection />);
    await expect(page.getByTestId('usage-by-person')).toBeVisible();
    await expect(page).toHaveScreenshot(`w8-settings-usage-${scheme}.png`, { fullPage: true });
  });

  test(`w14-usage-admin (${scheme})`, async ({ mount, page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.route('**/api/settings/usage**', (r) => r.fulfill({ json: admin }));
    await mount(<UsageSection />);
    await expect(page.getByTestId('usage-by-person')).toBeVisible();
    await expect(page).toHaveScreenshot(`w14-usage-admin-${scheme}.png`, { fullPage: true });
  });
}
