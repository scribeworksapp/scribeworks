import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import { AdminVoiceStory } from './AdminVoiceStory';

// Same viewport and scale as the mock-up shots, so the baselines pair with
// design/scr-1630-shared-voice-matching/png (W1, W2, W2b, W2c). Baselines come from CI's Playwright image, never from a
// laptop (the fonts differ). Only the card or the dialog is screenshotted: the page around it is other features'.
test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });

const golden = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL(`../../../../../contracts/voice-profiles/${name}.json`, import.meta.url),
      'utf8',
    ),
  ) as Record<string, unknown>;

const off = golden('admin-voice-view-shared-off');
const on = golden('admin-voice-view-shared-on');

const serve = (page: Page, view: Record<string, unknown>) =>
  page.route('**/api/admin/voice-profiles', (route) => route.fulfill({ json: view }));

const card = (page: Page) => page.getByTestId('admin-shared-card');

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`design parity: SCR-1630 W1, W2, W2b, W2c (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test(`scr1630-w1-turning-it-on (${scheme})`, async ({ mount, page }) => {
      await serve(page, off);
      await mount(<AdminVoiceStory />);
      const boxes = card(page).getByRole('checkbox');
      // all() doesn't wait, so wait for the card to load first.
      await expect(boxes).toHaveCount(4);
      for (const box of await boxes.all()) await box.check();
      await expect(card(page).getByRole('switch', { name: 'Shared matching' })).toBeEnabled();
      await expect(card(page)).toHaveScreenshot(`scr1630-w1-turning-it-on-${scheme}.png`);
    });

    test(`scr1630-w2-when-its-on (${scheme})`, async ({ mount, page }) => {
      await serve(page, on);
      await mount(<AdminVoiceStory />);
      await expect(card(page)).toContainText('Turned on by Mara Okafor');
      await expect(card(page)).toHaveScreenshot(`scr1630-w2-when-its-on-${scheme}.png`);
    });

    test(`scr1630-w2b-adding-a-place (${scheme})`, async ({ mount, page }) => {
      await serve(page, on);
      await mount(<AdminVoiceStory />);
      await card(page).getByRole('button', { name: 'Edit', exact: true }).click();
      await card(page).getByLabel('Add a place', { exact: true }).fill('Singapore');
      await card(page).getByLabel('Add a place', { exact: true }).press('Enter');
      const dialog = page.getByRole('alertdialog', { name: 'Add Singapore to the list?' });
      await expect(dialog).toBeVisible();
      await expect(dialog).toHaveScreenshot(`scr1630-w2b-adding-a-place-${scheme}.png`);
    });

    test(`scr1630-w2c-turning-it-off (${scheme})`, async ({ mount, page }) => {
      await serve(page, on);
      await mount(<AdminVoiceStory />);
      await card(page).getByRole('button', { name: 'Turn off shared matching' }).click();
      const dialog = page.getByRole('alertdialog', { name: 'Turn off shared matching?' });
      await expect(dialog).toBeVisible();
      await expect(dialog).toHaveScreenshot(`scr1630-w2c-turning-it-off-${scheme}.png`);
    });
  });
}
