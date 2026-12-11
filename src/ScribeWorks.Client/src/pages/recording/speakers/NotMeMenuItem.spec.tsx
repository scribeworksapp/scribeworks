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

const menuOf = (component: Locator, id: string) =>
  row(component, id).getByRole('menu', { name: /^Actions for/ });
const openMenu = async (component: Locator, speaker: SpeakerRow) => {
  await row(component, speaker.id)
    .getByRole('button', { name: `Actions for ${speaker.label}` })
    .click();
  return menuOf(component, speaker.id);
};
const itemNames = (menu: Locator) =>
  menu
    .getByRole('menuitem')
    .evaluateAll((items) => items.map((i) => i.getAttribute('aria-label') ?? i.textContent));

test('NotMe_OnMatchedRow_ShouldBeInTheMenuAfterMerge', async ({ mount, page }) => {
  const golden = readGolden('speakers-matched');
  await serve(page, golden);
  const component = await mount(<SpeakersStory />, route);
  const menu = await openMenu(component, find(golden, 'matched'));

  expect(await itemNames(menu)).toEqual(['Merge into…', 'Not me']);
  await expect(menu.getByTestId(testIds.notMeMenuItem)).toContainText(
    'Unnames this speaker. It won’t be matched to you again in this recording.',
  );
});

test('NotMe_ShouldPostIsMeFalseApplyAndCloseTheMenu', async ({ mount, page }) => {
  const golden = readGolden('speakers-matched');
  const posted = await serve(page, golden);
  const component = await mount(<SpeakersStory />, route);
  const matched = find(golden, 'matched');
  const menu = await openMenu(component, matched);

  await menu.getByRole('menuitem', { name: 'Not me' }).click();

  await expect(menu).toHaveCount(0);
  await expect(row(component, matched.id).getByTestId(testIds.matchChip)).toHaveCount(0);
  expect(posted).toEqual([{ id: matched.id, body: { isMe: false } }]);
});

test('NotMe_OnLoneMatchedSpeaker_ShouldBeTheOnlyItem', async ({ mount, page }) => {
  const golden = readGolden('one-speaker');
  golden.speakers.rows[0].match = 'matched';
  await serve(page, golden);
  const component = await mount(<SpeakersStory />, route);
  const menu = await openMenu(component, golden.speakers.rows[0]);

  expect(await itemNames(menu)).toEqual(['Not me']);
});

test('NotMe_WhenItFails_ShouldShowTheLineAndKeepTheMenuOpen', async ({ mount, page }) => {
  const golden = readGolden('speakers-matched');
  await serve(page, golden, { status: 409, error: 'speakers_busy' });
  const component = await mount(<SpeakersStory />, route);
  const matched = find(golden, 'matched');
  const menu = await openMenu(component, matched);

  await menu.getByRole('menuitem', { name: 'Not me' }).click();

  await expect(menu.getByRole('alert')).toHaveText(
    'Speakers are being identified. Try again when that’s done.',
  );
  await expect(menu).toBeVisible();
  await expect(row(component, matched.id).getByTestId(testIds.matchChip)).toHaveCount(1);
});
