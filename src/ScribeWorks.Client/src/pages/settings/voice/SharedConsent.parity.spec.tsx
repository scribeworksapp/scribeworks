import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/experimental-ct-react';
import type { VoiceConsent } from '../../../api/voiceProfileTypes';
import { sharedConsent, sharedOwn } from '../../../test-support/sharedVoiceFixtures';
import { ConsentDialog } from './ConsentDialog';
import { SharedConsentDialog } from './SharedConsentDialog';

const consent = JSON.parse(
  readFileSync(
    new URL(
      '../../../../../contracts/voice-profiles/voice-profile-page-none.json',
      import.meta.url,
    ),
    'utf8',
  ),
).consent as VoiceConsent;

// Same viewport and scale as the mock-up shots, so the baselines pair with design/scr-1630-shared-voice-matching/png.
// Baselines come from the CI Playwright image, never from a laptop (the fonts differ).
test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`design parity: shared consent W5, W6 (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
    });

    test(`scr1630-w5-my-recordings-only (${scheme})`, async ({ mount, page }) => {
      await mount(
        <ConsentDialog
          consent={consent}
          shared={sharedOwn}
          onAgreed={() => {}}
          onClose={() => {}}
        />,
      );
      await expect(page.getByRole('radio', { name: 'My recordings only' })).toBeChecked();
      await expect(page.getByRole('dialog')).toHaveScreenshot(
        `scr1630-w5-my-recordings-only-${scheme}.png`,
      );
    });

    test(`scr1630-w5-everyones-recordings (${scheme})`, async ({ mount, page }) => {
      await mount(
        <ConsentDialog
          consent={consent}
          shared={sharedOwn}
          onAgreed={() => {}}
          onClose={() => {}}
        />,
      );
      await page.getByRole('radio', { name: "Everyone's recordings on this server" }).check();
      await expect(page.getByRole('checkbox', { name: sharedConsent.tickLabel })).toBeVisible();
      await expect(page.getByRole('dialog')).toHaveScreenshot(
        `scr1630-w5-everyones-recordings-${scheme}.png`,
      );
    });

    test(`scr1630-w6-sign (${scheme})`, async ({ mount, page }) => {
      await mount(
        <SharedConsentDialog shared={sharedOwn} onSigned={() => {}} onClose={() => {}} />,
      );
      await page.getByRole('checkbox', { name: sharedConsent.tickLabel }).check();
      await page.getByRole('checkbox', { name: sharedConsent.residenceLabel }).check();
      await page.getByRole('textbox').fill('Lena Fischer');
      await page.getByRole('textbox').blur();
      await expect(page.getByRole('dialog')).toHaveScreenshot(`scr1630-w6-sign-${scheme}.png`);
    });
  });
}
