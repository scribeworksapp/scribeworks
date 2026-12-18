import { expect, test } from '@playwright/experimental-ct-react';
import { CloudModelsStory } from './CloudModelsStory';

// The width of the settings column, at the mock-up's scale. Baselines come from CI's Playwright image.
test.use({ viewport: { width: 1100, height: 700 }, deviceScaleFactor: 2 });

const admin = '/api/admin/transcription';

for (const scheme of ['light', 'dark'] as const) {
  test(`w3-allowing-cloud-models (${scheme})`, async ({ mount, page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    const component = await mount(<CloudModelsStory start="off" />);
    await component.getByRole('switch', { name: 'Allow cloud speech models' }).click();
    await expect(page.getByRole('alertdialog')).toBeVisible();
    await expect(page).toHaveScreenshot(`w3-allowing-cloud-models-${scheme}.png`);
  });

  test(`w4-cloud-models-allowed (${scheme})`, async ({ mount, page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    const component = await mount(<CloudModelsStory />);
    await expect(component.getByTestId('cloud-models')).toBeVisible();
    await expect(component).toHaveScreenshot(`w4-cloud-models-allowed-${scheme}.png`);
  });

  test(`w5-adding-a-cloud-model (${scheme})`, async ({ mount, page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    const component = await mount(
      <CloudModelsStory
        start="one-added"
        routes={{ [`GET ${admin}/cloud/available`]: 'transcription/cloud-available.json' }}
      />,
    );
    await component.getByRole('button', { name: 'Add a cloud speech model' }).click();
    const dialog = page.getByRole('dialog', { name: 'Add a cloud speech model' });
    await dialog.getByRole('radio', { name: 'openai/whisper-1' }).check();
    await expect(page).toHaveScreenshot(`w5-adding-a-cloud-model-${scheme}.png`);
  });
}
