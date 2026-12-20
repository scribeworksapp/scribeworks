import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/experimental-ct-react';
import type { VoiceProfilePage } from '../../../../api/voiceProfileTypes';
import { ProfileStatus } from '../ProfileStatus';

// Same viewport and scale as the mock-up shots, so the baselines pair with design/scr-1630-shared-voice-matching/png.
// Baselines come from CI's Playwright image, never from a laptop (the fonts differ). The panel is shot on its own box.
test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });

const golden = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL(
        `../../../../../../contracts/voice-profiles/voice-profile-page-${name}.json`,
        import.meta.url,
      ),
      'utf8',
    ),
  ) as VoiceProfilePage;

const noop = () => undefined;
const handlers = {
  onPage: noop,
  onCreate: noop,
  onTest: noop,
  onRemake: noop,
  onReconsent: noop,
  onDelete: noop,
};

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`design parity: where you're named (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.clock.install();
    });

    test(`scr1630-w4-own (${scheme})`, async ({ mount, page }) => {
      await mount(<ProfileStatus page={golden('ready-shared-own')} {...handlers} />);
      await expect(page.getByTestId('where-named')).toBeVisible();
      await expect(page.getByTestId('profile-status')).toHaveScreenshot(
        `scr1630-w4-own-${scheme}.png`,
      );
    });

    test(`scr1630-w7-named (${scheme})`, async ({ mount, page }) => {
      await mount(<ProfileStatus page={golden('ready-shared-everyone')} {...handlers} />);
      await expect(page.getByTestId('shared-named')).toBeVisible();
      await expect(page.getByTestId('profile-status')).toHaveScreenshot(
        `scr1630-w7-named-${scheme}.png`,
      );
    });

    test(`scr1630-w8-going-back (${scheme})`, async ({ mount, page }) => {
      await mount(<ProfileStatus page={golden('ready-shared-everyone')} {...handlers} />);
      await page.getByRole('radio', { name: /^My recordings only/ }).click();
      const dialog = page.getByRole('alertdialog');
      await expect(dialog).toBeVisible();
      await expect(dialog).toHaveScreenshot(`scr1630-w8-going-back-${scheme}.png`);
    });

    test(`scr1630-w8b-paused (${scheme})`, async ({ mount, page }) => {
      await mount(<ProfileStatus page={golden('ready-shared-paused')} {...handlers} />);
      await expect(page.getByTestId('shared-notice')).toBeVisible();
      await expect(page.getByTestId('profile-status')).toHaveScreenshot(
        `scr1630-w8b-paused-${scheme}.png`,
      );
    });
  });
}
