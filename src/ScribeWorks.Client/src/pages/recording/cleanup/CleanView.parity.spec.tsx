import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/experimental-ct-react';
import type { RecordingPage } from '../../../api/recordingsTypes';
import { goldenFile, goldenRecordingId, type GoldenName } from '../speakers/goldens';
import { SpeakersStory } from '../speakers/SpeakersStory';
import { withCleanText } from './cleanFixtures';
import { cleanupTestIds } from './testIds';

// Same viewport and scale as the mock-up shots (design/scr-4-cleanup/png and design/scr-5-speakers/png).
// Baselines come from CI's Playwright image, never from a laptop (the fonts differ).
test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });

const route = { hooksConfig: { route: `/recordings/${goldenRecordingId}` } };

const read = (name: GoldenName) =>
  JSON.parse(
    readFileSync(new URL(`../../../../../contracts/${goldenFile(name)}`, import.meta.url), 'utf8'),
  ) as RecordingPage;

const screens: { name: string; golden: GoldenName }[] = [
  { name: 'clean-with-speakers', golden: 'speakers' },
  { name: 'clean-without-speakers', golden: 'none' },
];

test.describe('design parity: the recording page in Clean, in light and dark', () => {
  for (const screen of screens) {
    for (const scheme of ['light', 'dark'] as const) {
      test(`${screen.name} (${scheme})`, async ({ mount, page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        const view = withCleanText(read(screen.golden));
        await page.route(`**/api/recordings/${goldenRecordingId}`, (r) =>
          r.request().method() === 'GET' ? r.fulfill({ json: view }) : r.fallback(),
        );
        const component = await mount(<SpeakersStory />, route);

        await expect(component.getByTestId(cleanupTestIds.transcript)).toBeVisible();
        await expect(page).toHaveScreenshot(`${screen.name}-${scheme}.png`, { fullPage: true });
      });
    }
  }
});
