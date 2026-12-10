import { expect, test } from '@playwright/experimental-ct-react';
import { goldenRecordingId, type GoldenName } from '../goldens';
import { SpeakersStory } from '../SpeakersStory';
import { testIds } from '../testIds';

// Same viewport and scale as the mock-up shots, so the baselines pair with design/scr-5-speakers/png.
// Baselines come from CI's playwright-report artifact, never from a laptop (the fonts differ).
test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });

const route = { hooksConfig: { route: `/recordings/${goldenRecordingId}` } };

const screens: { name: string; golden: GoldenName; wait: string }[] = [
  { name: 'w6-recording-with-speakers', golden: 'speakers', wait: 'Mara Okafor' },
  { name: 's9-identifying', golden: 'identifying', wait: 'Identifying speakers 40%' },
  { name: 's10-failed', golden: 'failed', wait: 'Retry' },
  { name: 's11-one-speaker', golden: 'one-speaker', wait: 'One speaker' },
  { name: 's12-needs-audio', golden: 'needs-audio', wait: 'Needs the audio' },
  { name: 's14-many-speakers', golden: 'many-speakers', wait: 'Speakers · 9' },
  { name: 'scr14-w7-you-matched', golden: 'speakers-matched', wait: 'Is this you?' },
];

test.describe('design parity: W6 and states S9–S12, S14 in light and dark', () => {
  for (const screen of screens) {
    for (const scheme of ['light', 'dark'] as const) {
      test(`${screen.name} (${scheme})`, async ({ mount, page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        const component = await mount(<SpeakersStory golden={screen.golden} />, route);

        await expect(component.getByTestId(testIds.speakersCard)).toContainText(screen.wait);
        await expect(page).toHaveScreenshot(`${screen.name}-${scheme}.png`, { fullPage: true });
      });
    }
  }
});

test.describe('design parity: W7 menu with Not me in light and dark', () => {
  for (const scheme of ['light', 'dark'] as const) {
    test(`scr14-w7-not-me-menu (${scheme})`, async ({ mount, page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      const component = await mount(<SpeakersStory golden="speakers-matched" />, route);
      const card = component.getByTestId(testIds.speakersCard);

      await card.getByRole('button', { name: 'Actions for Joel', exact: true }).click();
      await expect(card.getByTestId(testIds.notMeMenuItem)).toBeVisible();
      await expect(card).toHaveScreenshot(`scr14-w7-not-me-menu-${scheme}.png`);
    });
  }
});
