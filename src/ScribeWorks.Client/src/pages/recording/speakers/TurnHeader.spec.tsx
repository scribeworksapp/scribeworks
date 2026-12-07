import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/experimental-ct-react';
import type { RecordingPage } from '../../../api/recordingsTypes';
import { goldenFile, goldenRecordingId, type GoldenName } from './goldens';
import { SpeakersStory } from './SpeakersStory';
import { testIds } from './testIds';

const read = (name: GoldenName) =>
  JSON.parse(
    readFileSync(new URL(`../../../../../contracts/${goldenFile(name)}`, import.meta.url), 'utf8'),
  ) as RecordingPage;
const route = { hooksConfig: { route: `/recordings/${goldenRecordingId}` } };

// The number of turns the golden's segments make, by speaker.
function turnSpeakers(golden: RecordingPage) {
  const ids: (string | null)[] = [];
  for (const s of golden.segments)
    if (ids[ids.length - 1] !== s.speakerId || ids.length === 0) ids.push(s.speakerId);
  return ids;
}

test('Turns_OnTheSpeakersGolden_ShouldShowAvatarAndNamePerTurn', async ({ mount }) => {
  const golden = read('speakers');
  const component = await mount(<SpeakersStory golden="speakers" />, route);
  const expected = turnSpeakers(golden);
  const headers = component.getByTestId(testIds.turnHeader);

  await expect(headers).toHaveCount(expected.length);
  for (const [i, id] of expected.entries()) {
    const speaker = golden.speakers.rows.find((r) => r.id === id)!;
    const header = headers.nth(i);
    await expect(header).toHaveAttribute('data-speaker-id', speaker.id);
    await expect(header.getByRole('img', { name: speaker.label })).toBeVisible();
    await expect(header).toContainText(speaker.label);
  }
});

test('Turns_WhenUnnamed_ShouldShowSpeakerNAndANameAction', async ({ mount }) => {
  const golden = read('speakers');
  const unnamed = golden.speakers.rows.find((r) => r.name === null)!;
  const component = await mount(<SpeakersStory golden="speakers" />, route);
  const header = component.getByTestId(testIds.turnHeader).filter({ hasText: unnamed.label });

  await expect(header.getByRole('button', { name: unnamed.label })).toBeVisible();
  await header.getByRole('button', { name: unnamed.label }).click();
  await expect(component.getByTestId(testIds.nameDialog)).toHaveAttribute(
    'data-speaker-id',
    unnamed.id,
  );

  const named = component
    .getByTestId(testIds.turnHeader)
    .filter({ hasText: 'Mara Okafor' })
    .first();
  await expect(named.getByRole('button')).toHaveCount(0);
});

test('Turns_OnManySpeakers_ShouldUseGreyNumberedAvatarsAboveSix', async ({ mount }) => {
  const golden = read('many-speakers');
  const component = await mount(<SpeakersStory golden="many-speakers" />, route);
  const grey = golden.speakers.rows.find((r) => r.number === 7)!;
  const header = component.getByTestId(testIds.turnHeader).filter({ hasText: grey.label }).first();
  const avatar = header.getByRole('img', { name: grey.label });

  await expect(avatar).toHaveAttribute('data-tint', '0');
  await expect(avatar).toHaveText('7');
  await expect(avatar).toHaveClass(/bg-speaker-0\b/);
});

for (const name of ['identifying', 'failed'] as const) {
  test(`Turns_WhileIdentifyingOrFailed_ShouldReadAsV1 (${name})`, async ({ mount }) => {
    const golden = read(name);
    const component = await mount(<SpeakersStory golden={name} />, route);

    await expect(component.getByText(golden.segments[0].text)).toBeVisible();
    await expect(component.getByTestId(testIds.turnHeader)).toHaveCount(0);
  });
}

test('Turns_OnOneSpeaker_ShouldShowNoHeader', async ({ mount }) => {
  const golden = read('one-speaker');
  const component = await mount(<SpeakersStory golden="one-speaker" />, route);

  await expect(component.getByText(golden.segments[0].text)).toBeVisible();
  await expect(component.getByTestId(testIds.turnHeader)).toHaveCount(0);
});

test('Turns_ShouldPutTheAvatarOverTheTimeColumnAndTheNameBesideTheFirstLine', async ({ mount }) => {
  const golden = read('speakers');
  const first = golden.segments[0];
  const component = await mount(<SpeakersStory golden="speakers" />, route);
  const header = component.getByTestId(testIds.turnHeader).first();
  const avatar = await header.getByRole('img').boundingBox();
  const time = await component
    .getByRole('button', { name: `Play from ${first.timeLabel}` })
    .first()
    .boundingBox();
  const name = await header.getByText(/\S/).last().boundingBox();

  expect(Math.abs(avatar!.x - time!.x)).toBeLessThan(2);
  expect(name!.x).toBeGreaterThan(time!.x + 40);
  expect(avatar!.y).toBeLessThan(time!.y);
});

test('Turns_AsAViewer_ShouldAlignTheAvatarWithTheTimeColumnWithoutACheckboxGutter', async ({
  mount,
  page,
}) => {
  const golden = { ...read('speakers'), access: 'viewer' as const };
  await page.route(`**/api/recordings/${goldenRecordingId}`, (r) =>
    r.request().method() === 'GET' ? r.fulfill({ json: golden }) : r.fallback(),
  );
  const component = await mount(<SpeakersStory />, route);
  const header = component.getByTestId(testIds.turnHeader).first();
  const avatar = await header.getByRole('img').boundingBox();
  const time = await component
    .getByRole('button', { name: `Play from ${golden.segments[0].timeLabel}` })
    .first()
    .boundingBox();

  expect(Math.abs(avatar!.x - time!.x)).toBeLessThan(2);
});
