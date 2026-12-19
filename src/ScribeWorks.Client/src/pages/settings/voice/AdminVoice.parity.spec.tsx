import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import { AdminVoiceStory } from './AdminVoiceStory';

// Same viewport and scale as the mock-up shots, so the baselines pair with design/scr-14-voice-profile/png and
// design/scr-1027-voice-profile/png (W8c, W8d, S8). Baselines come from CI's Playwright image, never from a laptop (the fonts differ). Only the section or the dialog is
// screenshotted: the page around it is other features'.
test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });

const golden = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL(`../../../../../contracts/voice-profiles/${name}.json`, import.meta.url),
      'utf8',
    ),
  ) as Record<string, unknown>;

const off = golden('admin-voice-view');
const keysMissing = golden('admin-voice-view-keys-missing');
const unreadable = golden('admin-voice-view-unreadable');
const on = { ...unreadable, unreadableLabel: null };

const serve = (page: Page, view: Record<string, unknown>) =>
  page.route('**/api/admin/voice-profiles', (route) => route.fulfill({ json: view }));

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`design parity: W8, W9, S8 (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test(`scr14-w8a-off-filled (${scheme})`, async ({ mount, page }) => {
      await serve(page, off);
      await mount(<AdminVoiceStory />);
      await page
        .getByLabel('Retention policy link (required)', { exact: true })
        .fill('https://scribe.example.com/retention-policy');
      for (const box of await page.getByRole('checkbox').all()) await box.check();
      await expect(page.getByRole('switch', { name: 'Voice profiles', exact: true })).toBeEnabled();
      await expect(page.getByTestId('admin-voice-section')).toHaveScreenshot(
        `scr14-w8a-off-filled-${scheme}.png`,
      );
    });

    test(`scr14-w8b-on (${scheme})`, async ({ mount, page }) => {
      await serve(page, on);
      await mount(<AdminVoiceStory />);
      await expect(page.getByTestId('switch-pill')).toHaveText('On');
      await expect(page.getByTestId('admin-voice-section')).toHaveScreenshot(
        `scr14-w8b-on-${scheme}.png`,
      );
    });

    test(`scr14-w8-keys-missing (${scheme})`, async ({ mount, page }) => {
      await serve(page, keysMissing);
      await mount(<AdminVoiceStory />);
      await expect(page.getByTestId('voice-keys-off')).toBeVisible();
      await page
        .getByLabel('Retention policy link (required)', { exact: true })
        .fill('https://scribe.example.com/retention-policy');
      for (const box of await page.getByRole('checkbox').all()) await box.check();
      await expect(
        page.getByRole('switch', { name: 'Voice profiles', exact: true }),
      ).toBeDisabled();
      await expect(page.getByTestId('admin-voice-section')).toHaveScreenshot(
        `scr14-w8-keys-missing-${scheme}.png`,
      );
    });

    test(`scr1027-w8d-change-link (${scheme})`, async ({ mount, page }) => {
      await serve(page, on);
      await mount(<AdminVoiceStory />);
      await page
        .getByLabel('Retention policy link (required)', { exact: true })
        .fill('https://scribe.example.com/retention-policy-2027');
      await expect(page.getByTestId('admin-voice-section')).toContainText(
        'A new link asks everyone with a profile to sign again.',
      );
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      const dialog = page.getByRole('alertdialog', { name: 'Change the retention policy link?' });
      const boxes = dialog.getByRole('checkbox');
      await expect(boxes).toHaveCount(3);
      await boxes.nth(0).check();
      await boxes.nth(1).check();
      await expect(
        dialog.getByRole('button', { name: 'Change the link', exact: true }),
      ).toBeDisabled();
      await expect(dialog).toHaveScreenshot(`scr1027-w8d-change-link-${scheme}.png`);
    });

    test(`scr1027-s8-unreadable (${scheme})`, async ({ mount, page }) => {
      await serve(page, unreadable);
      await mount(<AdminVoiceStory />);
      const note = page.getByTestId('voice-unreadable');
      await expect(note).toContainText("2 voice prints can't be read");
      await expect(note).toHaveScreenshot(`scr1027-s8-unreadable-${scheme}.png`);
    });

    test(`scr14-w9-turn-off (${scheme})`, async ({ mount, page }) => {
      await serve(page, on);
      await mount(<AdminVoiceStory />);
      await page
        .getByRole('button', { name: 'Turn off and delete all voice prints', exact: true })
        .click();
      const dialog = page.getByRole('alertdialog', {
        name: 'Turn off and delete all voice prints?',
      });
      await dialog.getByLabel('Type DELETE to confirm', { exact: true }).fill('DELETE');
      await expect(
        dialog.getByRole('button', { name: 'Turn off and delete all voice prints', exact: true }),
      ).toBeEnabled();
      await expect(dialog).toHaveScreenshot(`scr14-w9-turn-off-${scheme}.png`);
    });
  });
}
