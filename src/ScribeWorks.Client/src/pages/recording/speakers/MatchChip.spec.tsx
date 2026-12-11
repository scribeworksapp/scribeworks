import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/experimental-ct-react';
import type { Locator } from 'playwright';
import type { RecordingPage, SpeakerRow } from '../../../api/recordingsTypes';
import { goldenFile, goldenRecordingId, type GoldenName } from './goldens';
import { SpeakersStory } from './SpeakersStory';
import { testIds } from './testIds';

function readGolden(name: GoldenName): RecordingPage {
  return JSON.parse(
    readFileSync(new URL(`../../../../../contracts/${goldenFile(name)}`, import.meta.url), 'utf8'),
  ) as RecordingPage;
}

const route = { hooksConfig: { route: `/recordings/${goldenRecordingId}` } };
const row = (component: Locator, id: string) =>
  component.getByTestId(testIds.speakersCard).locator(`[data-speaker-id="${id}"]`);
const headers = (component: Locator, id: string) =>
  component.getByTestId(testIds.turnHeader).and(component.locator(`[data-speaker-id="${id}"]`));
const find = (golden: RecordingPage, match: SpeakerRow['match']) =>
  golden.speakers.rows.find((r) => r.match === match)!;

test('Chip_OnMatchedRow_ShouldShowInCardAndTurnHeaderWithTooltip', async ({ mount, page }) => {
  const golden = readGolden('speakers-matched');
  await page.route(`**/api/recordings/${goldenRecordingId}`, (r) => r.fulfill({ json: golden }));
  const component = await mount(<SpeakersStory />, route);
  const matched = find(golden, 'matched');

  const inCard = row(component, matched.id).getByTestId(testIds.matchChip);
  await expect(inCard).toHaveText('Matched');
  await expect(inCard).toHaveAttribute('title', 'Recognised from your voice profile');
  await expect(
    row(component, matched.id).getByLabel('Matched. Recognised from your voice profile'),
  ).toHaveCount(1);
  await inCard.focus();
  await expect(page.getByRole('tooltip')).toHaveText('Recognised from your voice profile');
  await expect(headers(component, matched.id).first().getByTestId(testIds.matchChip)).toHaveText(
    'Matched',
  );
  await expect(component.getByTestId(testIds.matchChip).first()).not.toContainText(/\d/);
});

test('Chip_OnSuggestedOrNullRow_ShouldNotRender', async ({ mount, page }) => {
  const golden = readGolden('speakers-matched');
  await page.route(`**/api/recordings/${goldenRecordingId}`, (r) => r.fulfill({ json: golden }));
  const component = await mount(<SpeakersStory />, route);

  await expect(component.getByTestId(testIds.speakersCard)).toBeVisible();
  for (const match of ['suggested', null] as const) {
    const { id } = find(golden, match);
    await expect(row(component, id).getByTestId(testIds.matchChip)).toHaveCount(0);
    await expect(headers(component, id).getByTestId(testIds.matchChip)).toHaveCount(0);
  }
});
