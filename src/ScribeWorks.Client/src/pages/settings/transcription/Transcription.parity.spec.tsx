import { expect, test } from '@playwright/experimental-ct-react';
import { TranscriptionSectionStory } from './TranscriptionSectionStory';

// The width of the settings column, at the mock-up's scale. Baselines come from CI's Playwright image.
test.use({ viewport: { width: 1100, height: 900 }, deviceScaleFactor: 2 });

const admin = '/api/admin/transcription';

for (const scheme of ['light', 'dark'] as const) {
  test(`w1-transcription-big-server (${scheme})`, async ({ mount, page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await mount(<TranscriptionSectionStory />);
    const area = page.getByTestId('transcription-local-area');
    await expect(area.getByTestId('local-models')).toBeVisible();
    await expect(area).toHaveScreenshot(`w1-transcription-big-server-${scheme}.png`);
  });

  test(`w2-transcription-small-server (${scheme})`, async ({ mount, page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await mount(
      <TranscriptionSectionStory
        routes={{ [`GET ${admin}`]: 'transcription/admin-small-server.json' }}
      />,
    );
    const area = page.getByTestId('transcription-local-area');
    await expect(area.getByTestId('local-models')).toBeVisible();
    await expect(area).toHaveScreenshot(`w2-transcription-small-server-${scheme}.png`);
  });

  test(`w7-transcription-remove-model (${scheme})`, async ({ mount, page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await mount(<TranscriptionSectionStory />);
    await page.getByRole('button', { name: 'Remove Parakeet TDT 0.6B v3 · int8' }).click();
    await expect(page.getByRole('alertdialog')).toBeVisible();
    await expect(page).toHaveScreenshot(`w7-transcription-remove-model-${scheme}.png`);
  });
}
