import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright';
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

// What the server answers: the golden with that row's match settled. Yes makes it Matched; No clears it and the name.
function answered(golden: RecordingPage, id: string, isMe: boolean): RecordingPage {
  const view = structuredClone(golden);
  const target = view.speakers.rows.find((r) => r.id === id)!;
  target.match = isMe ? 'matched' : null;
  if (!isMe) target.name = null;
  return view;
}

// Serves the recording, and records the speaker id and body of each POST .../speakers/{id}/me; fail answers it with an error instead.
async function serve(page: Page, golden: RecordingPage, fail?: { status: number; error: string }) {
  const posted: { id: string; body: unknown }[] = [];
  await page.route(`**/api/recordings/${goldenRecordingId}`, (r) =>
    r.request().method() === 'GET' ? r.fulfill({ json: golden }) : r.fallback(),
  );
  await page.route(`**/api/recordings/${goldenRecordingId}/speakers/*/me`, (r) => {
    const body = r.request().postDataJSON() as { isMe: boolean };
    const id = r.request().url().split('/').at(-2)!;
    posted.push({ id, body });
    return fail
      ? r.fulfill({ status: fail.status, json: { error: fail.error } })
      : r.fulfill({ json: answered(golden, id, body.isMe) });
  });
  return posted;
}

test('IsThisYou_Yes_ShouldPostIsMeTrueAndApplyTheView', async ({ mount, page }) => {
  const golden = readGolden('speakers-matched');
  const posted = await serve(page, golden);
  const component = await mount(<SpeakersStory />, route);
  const suggested = find(golden, 'suggested');
  const ask = row(component, suggested.id).getByTestId(testIds.isThisYou);

  await expect(ask).toContainText('Is this you?');
  await ask.getByRole('button', { name: 'Yes, it’s me' }).click();

  await expect(row(component, suggested.id).getByTestId(testIds.matchChip)).toHaveCount(1);
  await expect(row(component, suggested.id).getByTestId(testIds.isThisYou)).toHaveCount(0);
  expect(posted).toEqual([{ id: suggested.id, body: { isMe: true } }]);
});

test('IsThisYou_No_ShouldPostIsMeFalseAndApplyTheView', async ({ mount, page }) => {
  const golden = readGolden('speakers-matched');
  const posted = await serve(page, golden);
  const component = await mount(<SpeakersStory />, route);
  const suggested = find(golden, 'suggested');

  await row(component, suggested.id)
    .getByTestId(testIds.isThisYou)
    .getByRole('button', { name: 'No', exact: true })
    .click();

  await expect(row(component, suggested.id).getByTestId(testIds.isThisYou)).toHaveCount(0);
  await expect(row(component, suggested.id).getByTestId(testIds.matchChip)).toHaveCount(0);
  expect(posted).toEqual([{ id: suggested.id, body: { isMe: false } }]);
});

test('IsThisYou_WhenSpeakersBusy_ShouldShowTheLineAndKeepTheRow', async ({ mount, page }) => {
  const golden = readGolden('speakers-matched');
  const posted = await serve(page, golden, { status: 409, error: 'speakers_busy' });
  const component = await mount(<SpeakersStory />, route);
  const suggested = find(golden, 'suggested');
  const ask = row(component, suggested.id).getByTestId(testIds.isThisYou);

  await ask.getByRole('button', { name: 'Yes, it’s me' }).click();

  await expect(ask.getByRole('alert')).toHaveText(
    'Speakers are being identified. Try again when that’s done.',
  );
  await expect(ask.getByRole('button', { name: 'Yes, it’s me' })).toBeEnabled();
  await expect(row(component, suggested.id).getByTestId(testIds.matchChip)).toHaveCount(0);
  expect(posted).toHaveLength(1);
});

test('IsThisYou_OnOtherFailure_ShouldShowTheGenericLine', async ({ mount, page }) => {
  const golden = readGolden('speakers-matched');
  await serve(page, golden, { status: 500, error: 'server_error' });
  const component = await mount(<SpeakersStory />, route);
  const ask = row(component, find(golden, 'suggested').id).getByTestId(testIds.isThisYou);

  await ask.getByRole('button', { name: 'No', exact: true }).click();

  await expect(ask.getByRole('alert')).toHaveText('Couldn’t save that. Try again.');
});

test('IsThisYou_OnPhoneFoundRecording_ShouldShowForAHintedSpeaker', async ({ mount, page }) => {
  const golden = readGolden('speakers-phone');
  const hinted = golden.speakers.rows[0];
  hinted.match = 'suggested';
  const posted = await serve(page, golden);
  const component = await mount(<SpeakersStory />, route);

  await expect(component.getByTestId(testIds.speakersCard)).toContainText('Found on phone');
  await row(component, hinted.id)
    .getByTestId(testIds.isThisYou)
    .getByRole('button', { name: 'Yes, it’s me' })
    .click();

  await expect(row(component, hinted.id).getByTestId(testIds.matchChip)).toHaveCount(1);
  expect(posted).toEqual([{ id: hinted.id, body: { isMe: true } }]);
});

test('IsThisYou_InTurnHeader_ShouldAnswerToo', async ({ mount, page }) => {
  const golden = readGolden('speakers-matched');
  const posted = await serve(page, golden);
  const component = await mount(<SpeakersStory />, route);
  const suggested = find(golden, 'suggested');

  await headers(component, suggested.id)
    .first()
    .getByRole('button', { name: 'Yes, it’s me' })
    .click();

  await expect(headers(component, suggested.id).first().getByTestId(testIds.matchChip)).toHaveCount(
    1,
  );
  await expect(component.getByTestId(testIds.isThisYou)).toHaveCount(0);
  expect(posted).toEqual([{ id: suggested.id, body: { isMe: true } }]);
});
