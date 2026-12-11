import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright';
import type { RecordingPage } from '../../../api/recordingsTypes';
import { goldenFile, goldenRecordingId, type GoldenName } from './goldens';
import { SpeakersStory } from './SpeakersStory';
import { testIds } from './testIds';

// Which match parts mount on which row. Root test ids only: the parts themselves are filled in elsewhere.
function readGolden(name: GoldenName): RecordingPage {
  return JSON.parse(
    readFileSync(new URL(`../../../../../contracts/${goldenFile(name)}`, import.meta.url), 'utf8'),
  ) as RecordingPage;
}

const route = { hooksConfig: { route: `/recordings/${goldenRecordingId}` } };

async function serve(page: Page, golden: RecordingPage) {
  await page.route(`**/api/recordings/${goldenRecordingId}`, (r) =>
    r.request().method() === 'GET' ? r.fulfill({ json: golden }) : r.fallback(),
  );
}

const row = (component: Locator, id: string) =>
  component.getByTestId(testIds.speakersCard).locator(`[data-speaker-id="${id}"]`);
const headers = (component: Locator, id: string) =>
  component.getByTestId(testIds.turnHeader).and(component.locator(`[data-speaker-id="${id}"]`));
const turnsOf = (golden: RecordingPage, id: string) => {
  let turns = 0;
  let last: string | null = null;
  for (const s of golden.segments) {
    if (s.speakerId === id && last !== id) turns += 1;
    last = s.speakerId;
  }
  return turns;
};
const byMatch = (golden: RecordingPage, match: 'matched' | 'suggested' | null) =>
  golden.speakers.rows.find((r) => r.match === match)!;

test('Mounts_OnMatchedRow_ShouldHaveChipAndNotMe', async ({ mount, page }) => {
  const golden = readGolden('speakers-matched');
  await serve(page, golden);
  const component = await mount(<SpeakersStory />, route);
  const matched = byMatch(golden, 'matched');

  await expect(row(component, matched.id).getByTestId(testIds.matchChip)).toHaveCount(1);
  await expect(row(component, matched.id).getByTestId(testIds.isThisYou)).toHaveCount(0);
  await expect(headers(component, matched.id)).toHaveCount(turnsOf(golden, matched.id));
  await expect(headers(component, matched.id).getByTestId(testIds.matchChip)).toHaveCount(
    turnsOf(golden, matched.id),
  );
  await expect(component.getByTestId(testIds.notMeMenuItem)).toHaveCount(0);
  await row(component, matched.id)
    .getByRole('button', { name: `Actions for ${matched.label}` })
    .click();
  await expect(row(component, matched.id).getByTestId(testIds.notMeMenuItem)).toHaveCount(1);
});

test('Mounts_OnSuggestedRow_ShouldHaveIsThisYouOnly', async ({ mount, page }) => {
  const golden = readGolden('speakers-matched');
  await serve(page, golden);
  const component = await mount(<SpeakersStory />, route);
  const suggested = byMatch(golden, 'suggested');

  await expect(row(component, suggested.id).getByTestId(testIds.isThisYou)).toHaveCount(1);
  await expect(headers(component, suggested.id).getByTestId(testIds.isThisYou)).toHaveCount(
    turnsOf(golden, suggested.id),
  );
  await expect(row(component, suggested.id).getByTestId(testIds.matchChip)).toHaveCount(0);
  await expect(headers(component, suggested.id).getByTestId(testIds.matchChip)).toHaveCount(0);
  await row(component, suggested.id)
    .getByRole('button', { name: `Actions for ${suggested.label}` })
    .click();
  await expect(row(component, suggested.id).getByTestId(testIds.notMeMenuItem)).toHaveCount(0);
});

test('Mounts_OnNullRow_ShouldHaveNone', async ({ mount, page }) => {
  const golden = readGolden('speakers-matched');
  await serve(page, golden);
  const component = await mount(<SpeakersStory />, route);
  const plain = byMatch(golden, null);

  await expect(headers(component, plain.id)).toHaveCount(turnsOf(golden, plain.id));
  for (const id of [testIds.matchChip, testIds.isThisYou, testIds.notMeMenuItem]) {
    await expect(row(component, plain.id).getByTestId(id)).toHaveCount(0);
    await expect(headers(component, plain.id).getByTestId(id)).toHaveCount(0);
  }
});

test('Mounts_MatchNote_ShouldMountOnce', async ({ mount, page }) => {
  await serve(page, readGolden('speakers-matched'));
  const component = await mount(<SpeakersStory />, route);

  await expect(component.getByTestId(testIds.speakersCard)).toBeVisible();
  await expect(component.getByTestId(testIds.matchNote)).toHaveCount(1);
});

test('Mounts_LoneMatchedSpeaker_ShouldShowMenuWithMergeHidden', async ({ mount, page }) => {
  const golden = readGolden('one-speaker');
  golden.speakers.rows[0].match = 'matched';
  await serve(page, golden);
  const component = await mount(<SpeakersStory />, route);
  const only = golden.speakers.rows[0];

  await row(component, only.id)
    .getByRole('button', { name: `Actions for ${only.label}` })
    .click();
  await expect(row(component, only.id).getByRole('menuitem', { name: 'Merge into…' })).toHaveCount(
    0,
  );
  await expect(row(component, only.id).getByTestId(testIds.notMeMenuItem)).toHaveCount(1);
});

test('Mounts_OnSpeakersGolden_ShouldRenderNone', async ({ mount, page }) => {
  await serve(page, readGolden('speakers'));
  const component = await mount(<SpeakersStory />, route);

  await expect(component.getByTestId(testIds.speakersCard)).toBeVisible();
  for (const id of [
    testIds.matchChip,
    testIds.isThisYou,
    testIds.notMeMenuItem,
    testIds.matchNote,
  ]) {
    await expect(component.getByTestId(id)).toHaveCount(0);
  }
});
