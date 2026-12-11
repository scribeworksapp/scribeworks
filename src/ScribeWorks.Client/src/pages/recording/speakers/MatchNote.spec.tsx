import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/experimental-ct-react';
import type { RecordingPage } from '../../../api/recordingsTypes';
import { goldenFile, goldenRecordingId, type GoldenName } from './goldens';
import { SpeakersStory } from './SpeakersStory';
import { testIds } from './testIds';

function readGolden(name: GoldenName): RecordingPage {
  return JSON.parse(
    readFileSync(new URL(`../../../../../contracts/${goldenFile(name)}`, import.meta.url), 'utf8'),
  ) as RecordingPage;
}

const route = { hooksConfig: { route: `/recordings/${goldenRecordingId}` } };
const note =
  'Matched speakers come from your voice profile. Names you give by hand are never changed.';

test('Note_WhenARowMatches_ShouldSitBetweenFooterLabelAndShortLabel', async ({ mount, page }) => {
  const golden = readGolden('speakers-matched');
  golden.speakers.footerLabel = 'Speakers were found by the server.';
  golden.speakers.shortLabel = 'Only a short clip was heard.';
  await page.route(`**/api/recordings/${goldenRecordingId}`, (r) => r.fulfill({ json: golden }));
  const component = await mount(<SpeakersStory />, route);
  const parts = component
    .getByTestId(testIds.speakersCard)
    .locator('p')
    .filter({ hasText: /Speakers were found|Matched speakers come|Only a short clip/ });

  await expect(parts).toHaveText([golden.speakers.footerLabel, note, golden.speakers.shortLabel]);
  await expect(component.getByTestId(testIds.matchNote)).toHaveText(note);
});

test('Note_WhenOnlyASuggestion_ShouldShow', async ({ mount, page }) => {
  const golden = readGolden('speakers-phone');
  golden.speakers.rows[0].match = 'suggested';
  await page.route(`**/api/recordings/${goldenRecordingId}`, (r) => r.fulfill({ json: golden }));
  const component = await mount(<SpeakersStory />, route);

  await expect(component.getByTestId(testIds.matchNote)).toHaveText(note);
});

test('Note_WhenNoRowMatches_ShouldNotRender', async ({ mount, page }) => {
  await page.route(`**/api/recordings/${goldenRecordingId}`, (r) =>
    r.fulfill({ json: readGolden('speakers') }),
  );
  const component = await mount(<SpeakersStory />, route);

  await expect(component.getByTestId(testIds.speakersCard)).toBeVisible();
  await expect(component.getByTestId(testIds.matchNote)).toHaveCount(0);
});
