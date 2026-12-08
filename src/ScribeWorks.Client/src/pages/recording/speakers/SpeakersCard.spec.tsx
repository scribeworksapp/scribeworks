import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright';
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
const identifyPath = `**/api/recordings/${goldenRecordingId}/speakers/identify`;

// Serves the recording, and records the body of every identify POST; identifyStatus answers it (202 with the identifying view by default).
async function serve(page: Page, golden: GoldenName, identifyStatus = 202) {
  const posted: unknown[] = [];
  await page.route(`**/api/recordings/${goldenRecordingId}`, (r) =>
    r.request().method() === 'GET' ? r.fulfill({ json: readGolden(golden) }) : r.fallback(),
  );
  await page.route(identifyPath, (r) => {
    posted.push(r.request().postDataJSON());
    return identifyStatus === 202
      ? r.fulfill({ status: 202, json: readGolden('identifying') })
      : r.fulfill({ status: identifyStatus, json: { error: 'speakers_busy' } });
  });
  return posted;
}

const card = (component: Locator) => component.getByTestId(testIds.speakersCard);

test('Card_OnTheSpeakersGolden_ShouldListRowsWithTalkTimeAndShare', async ({ mount, page }) => {
  await serve(page, 'speakers');
  const golden = readGolden('speakers');
  const component = await mount(<SpeakersStory />, route);
  const speakers = card(component);

  await expect(speakers).toContainText(`Speakers · ${golden.speakers.rows.length}`);
  const items = speakers.getByRole('listitem');
  await expect(items).toHaveCount(golden.speakers.rows.length);
  for (const [i, row] of golden.speakers.rows.entries()) {
    await expect(items.nth(i)).toContainText(`${row.talkLabel} · ${row.sharePct}%`);
    await expect(items.nth(i).getByRole('img', { name: row.label })).toBeVisible();
    if (row.name !== null) await expect(items.nth(i)).toContainText(row.name);
    else await expect(items.nth(i).getByRole('button', { name: 'Name…' })).toBeVisible();
    if (row.isYou) await expect(items.nth(i)).toContainText('You');
  }
  await expect(speakers).not.toContainText('Matched');
  await expect(speakers).not.toContainText('Forget voice');
});

test('Card_RowMenu_ShouldCallOpenNameOpenMergeAndPlayClip', async ({ mount, page }) => {
  await serve(page, 'speakers');
  const golden = readGolden('speakers');
  const mara = golden.speakers.rows.find((r) => r.name === 'Mara Okafor')!;
  const component = await mount(<SpeakersStory />, route);
  const item = card(component).locator(`[data-speaker-id="${mara.id}"]`);
  await expect(item).toBeVisible();
  await component.locator('audio').evaluate((a: HTMLAudioElement) => {
    a.play = () => Promise.resolve();
  });
  const menuButton = item.getByRole('button', { name: 'Actions for Mara Okafor' });

  // Rename, play and more are always shown, with no hover needed.
  await expect(item.getByRole('button', { name: 'Rename Mara Okafor' })).toBeVisible();
  await expect(item.getByRole('button', { name: 'Play a sample of Mara Okafor' })).toBeVisible();
  await expect(menuButton).toBeVisible();

  await item.getByRole('button', { name: 'Rename Mara Okafor' }).click();
  await expect(component.getByTestId(testIds.nameDialog)).toHaveAttribute(
    'data-speaker-id',
    mara.id,
  );
  await component.getByTestId(testIds.nameDialog).getByRole('button', { name: 'Cancel' }).click();

  await menuButton.click();
  await expect(item.getByRole('menuitem')).toHaveText(['Merge into…']);
  await item.getByRole('menuitem', { name: 'Merge into…' }).click();
  await expect(component.getByTestId(testIds.mergeDialog)).toHaveAttribute(
    'data-speaker-id',
    mara.id,
  );
  await component.getByTestId(testIds.mergeDialog).getByRole('button', { name: 'Cancel' }).click();

  await item.getByRole('button', { name: 'Play a sample of Mara Okafor' }).click();
  expect(
    await component.locator('audio').evaluate((a: HTMLAudioElement) => a.currentTime),
  ).toBeCloseTo(mara.samples[0].startMs / 1000, 1);
  await expect(item.getByRole('menu')).toHaveCount(0);
});

test('Card_WhileIdentifying_ShouldShowProgressAndStatusInWords', async ({ mount, page }) => {
  await serve(page, 'identifying');
  const golden = readGolden('identifying');
  const component = await mount(<SpeakersStory />, route);
  const speakers = card(component);

  await expect(speakers).toContainText('Identifying speakers 40%');
  await expect(speakers.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '40');
  await expect(speakers).toContainText(golden.speakers.statusLabel!);
  await expect(speakers.getByRole('listitem')).toHaveCount(0);
});

test('Card_WhenFailed_ShouldShowTheReasonAndRetry', async ({ mount, page }) => {
  const posted = await serve(page, 'failed');
  const golden = readGolden('failed');
  const component = await mount(<SpeakersStory />, route);
  const speakers = card(component);

  await expect(speakers).toContainText('Couldn’t identify speakers');
  await expect(speakers).toContainText(golden.speakers.errorLabel!);
  await expect(speakers.locator('div.bg-danger-soft svg')).toHaveCount(1);
  await expect(speakers.getByRole('button', { name: 'Retry' }).locator('svg')).toHaveCount(1);
  await speakers.getByRole('button', { name: 'Retry' }).click();

  await expect.poll(() => posted).toEqual([{ keepFixes: true, expectedSpeakers: null }]);
  await expect(speakers).toContainText('Identifying speakers');
});

test('Card_WhenOneSpeaker_ShouldOfferIdentifyAgainWithMore', async ({ mount, page }) => {
  const posted = await serve(page, 'one-speaker');
  const component = await mount(<SpeakersStory />, route);
  const speakers = card(component);

  await expect(speakers).toContainText('One speaker');
  await expect(speakers.getByRole('listitem')).toHaveCount(1);
  await expect(speakers.getByRole('listitem')).toContainText('One speaker');
  await expect(speakers.getByRole('button', { name: /Merge/ })).toHaveCount(0);
  await speakers.getByRole('button', { name: 'Identify again with 2 or more speakers' }).click();

  const dialog = component.getByRole('dialog', { name: 'Identify speakers again?' });
  await expect(dialog.getByLabel('Expected speakers')).toHaveValue('2');
  await dialog.getByRole('button', { name: 'Identify speakers' }).click();
  await expect.poll(() => posted).toEqual([{ keepFixes: true, expectedSpeakers: 2 }]);
});

test('Card_WhenNeedsAudio_ShouldSayWhereTheAudioIs', async ({ mount, page }) => {
  await serve(page, 'needs-audio');
  const golden = readGolden('needs-audio');
  const component = await mount(<SpeakersStory />, route);
  const speakers = card(component);

  await expect(speakers).toContainText('Needs the audio');
  await expect(speakers).toContainText(golden.speakers.statusLabel!);
  await expect(speakers.getByRole('button', { name: /Identify|Retry/ })).toHaveCount(0);
});

test('Card_WhenShortSpeakers_ShouldShowTheFlag', async ({ mount, page }) => {
  await serve(page, 'many-speakers');
  const golden = readGolden('many-speakers');
  const component = await mount(<SpeakersStory />, route);
  const speakers = card(component);

  await expect(speakers).toContainText(`Speakers · ${golden.speakers.rows.length}`);
  await expect(speakers).toContainText(golden.speakers.shortLabel!);
  await expect(speakers.getByRole('listitem')).toHaveCount(golden.speakers.rows.length);
  // From the seventh speaker on the avatar is grey with the number, and the name still shows.
  await expect(speakers.getByRole('img', { name: 'Tom Becker' })).toHaveAttribute('data-tint', '0');
  await expect(speakers).toContainText('Tom Becker');
});

test('IdentifyAgain_ShouldDefaultToKeepAndSendExpectedSpeakers', async ({ mount, page }) => {
  const posted = await serve(page, 'speakers');
  const golden = readGolden('speakers');
  const component = await mount(<SpeakersStory />, route);
  await card(component).getByRole('button', { name: 'Identify again' }).click();

  const dialog = component.getByRole('dialog', { name: 'Identify speakers again?' });
  await expect(dialog).toContainText(golden.speakers.fixesLabel!);
  await expect(dialog.getByLabel('Keep my names and fixes')).toBeChecked();
  await expect(dialog.getByLabel('Expected speakers')).toHaveValue('');
  await dialog.getByLabel('Expected speakers').selectOption('3');
  await dialog.getByRole('button', { name: 'Identify speakers' }).click();

  await expect.poll(() => posted).toEqual([{ keepFixes: true, expectedSpeakers: 3 }]);
  await expect(dialog).toHaveCount(0);
  await expect(card(component)).toContainText('Identifying speakers');
});

test('IdentifyAgain_StartOver_ShouldSendKeepFixesFalse', async ({ mount, page }) => {
  const posted = await serve(page, 'speakers');
  const component = await mount(<SpeakersStory />, route);
  await card(component).getByRole('button', { name: 'Identify again' }).click();

  const dialog = component.getByRole('dialog', { name: 'Identify speakers again?' });
  await dialog.getByLabel('Start over').check();
  await dialog.getByRole('button', { name: 'Identify speakers' }).click();

  await expect.poll(() => posted).toEqual([{ keepFixes: false, expectedSpeakers: null }]);
});

test('IdentifyAgain_WhenBusy_ShouldSaySoInWords', async ({ mount, page }) => {
  const posted = await serve(page, 'speakers', 409);
  const component = await mount(<SpeakersStory />, route);
  await card(component).getByRole('button', { name: 'Identify again' }).click();

  const dialog = component.getByRole('dialog', { name: 'Identify speakers again?' });
  await dialog.getByRole('button', { name: 'Identify speakers' }).click();

  await expect(dialog.getByRole('alert')).toContainText('already being identified');
  expect(posted).toHaveLength(1);
  await expect(dialog).toBeVisible();
});

for (const state of ['queued', 'running', 'failed'] as const) {
  test(`Card_WhenReRunIs_${state}_ShouldKeepShowingTheStoredRows`, async ({ mount, page }) => {
    const stored = readGolden('speakers');
    const view = {
      ...stored,
      speakers: { ...stored.speakers, state, progressPct: state === 'running' ? 40 : null },
    };
    await page.route(`**/api/recordings/${goldenRecordingId}`, (r) =>
      r.request().method() === 'GET' ? r.fulfill({ json: view }) : r.fallback(),
    );
    const component = await mount(<SpeakersStory />, route);

    await expect(card(component)).toHaveAttribute('data-state', state);
    await expect(card(component).getByRole('listitem')).toHaveCount(stored.speakers.rows.length);
  });
}

test('Card_AsAViewer_ShouldShowNamesButNoControls', async ({ mount, page }) => {
  const view = { ...readGolden('speakers'), access: 'viewer' as const };
  await page.route(`**/api/recordings/${goldenRecordingId}`, (r) =>
    r.request().method() === 'GET' ? r.fulfill({ json: view }) : r.fallback(),
  );
  const component = await mount(<SpeakersStory />, route);
  const speakers = card(component);

  await expect(speakers.getByRole('listitem')).toHaveCount(view.speakers.rows.length);
  await expect(speakers.getByRole('button')).toHaveCount(0);
  await expect(speakers).not.toContainText('Identify again');
  await expect(speakers).not.toContainText('Wrong person on a line?');
  await expect(component.getByTestId(testIds.turnHeader).first().getByRole('button')).toHaveCount(
    0,
  );
  await expect(component.getByRole('button', { name: 'Name…' })).toHaveCount(0);
});

test('Card_AsAnOwner_ShouldShowTheHelpLine', async ({ mount, page }) => {
  await serve(page, 'speakers');
  const component = await mount(<SpeakersStory />, route);

  await expect(card(component)).toContainText('Wrong person on a line? Select the lines');
});

test('Card_WhenDoneWithNoRows_ShouldSayNoSpeakersFound', async ({ mount, page }) => {
  const view = {
    ...readGolden('speakers'),
    speakers: { ...readGolden('speakers').speakers, rows: [], timeline: [] },
  };
  await page.route(`**/api/recordings/${goldenRecordingId}`, (r) =>
    r.request().method() === 'GET' ? r.fulfill({ json: view }) : r.fallback(),
  );
  const component = await mount(<SpeakersStory />, route);

  await expect(card(component)).toContainText('No speakers found');
  await expect(card(component).getByRole('button')).toHaveCount(0);
});

test('Card_RowActions_ShouldBeReachableByKeyboardAndShowTimeUnderTheBar', async ({
  mount,
  page,
}) => {
  await serve(page, 'speakers');
  const golden = readGolden('speakers');
  const mara = golden.speakers.rows.find((r) => r.name === 'Mara Okafor')!;
  const component = await mount(<SpeakersStory />, route);
  const item = card(component).locator(`[data-speaker-id="${mara.id}"]`);

  await item.getByRole('button', { name: 'Rename Mara Okafor' }).focus();
  await expect(item.getByRole('button', { name: 'Rename Mara Okafor' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(item.getByRole('button', { name: 'Play a sample of Mara Okafor' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(item.getByRole('button', { name: 'Actions for Mara Okafor' })).toBeFocused();

  const bar = await item.locator('[aria-hidden="true"].h-1').boundingBox();
  const time = await item.getByText(`${mara.talkLabel} · ${mara.sharePct}%`).boundingBox();
  expect(time!.y).toBeGreaterThan(bar!.y);
});

test('Card_RowActions_ShouldShowOnHoverOrFocusAndStayInTheTabOrder', async ({ mount, page }) => {
  await serve(page, 'speakers');
  const golden = readGolden('speakers');
  const mara = golden.speakers.rows.find((r) => r.name === 'Mara Okafor')!;
  const component = await mount(<SpeakersStory />, route);
  const item = card(component).locator(`[data-speaker-id="${mara.id}"]`);
  const actions = item.getByRole('button', { name: 'Rename Mara Okafor' }).locator('..');

  await page.mouse.move(0, 0);
  await expect(actions).toHaveCSS('opacity', '0');
  await item.hover();
  await expect(actions).toHaveCSS('opacity', '1');
  await page.mouse.move(0, 0);
  await expect(actions).toHaveCSS('opacity', '0');
  await item.getByRole('button', { name: 'Rename Mara Okafor' }).focus();
  await expect(actions).toHaveCSS('opacity', '1');
});

test('Card_PlayWithoutASample_ShouldBeDisabledNotRemoved', async ({ mount, page }) => {
  const golden = readGolden('speakers');
  const view = {
    ...golden,
    speakers: {
      ...golden.speakers,
      rows: golden.speakers.rows.map((r) => ({ ...r, samples: [] })),
    },
  };
  await page.route(`**/api/recordings/${goldenRecordingId}`, (r) =>
    r.request().method() === 'GET' ? r.fulfill({ json: view }) : r.fallback(),
  );
  const component = await mount(<SpeakersStory />, route);
  await expect(
    card(component)
      .getByRole('button', { name: /^Play a sample of/ })
      .first(),
  ).toBeDisabled();
});

test('Card_ShouldShowTagFooterAndRows for a recording found on phone', async ({ mount, page }) => {
  await serve(page, 'speakers-phone');
  const golden = readGolden('speakers-phone').speakers;
  const component = await mount(<SpeakersStory />, route);

  await expect(card(component)).toContainText(golden.sourceTag!);
  await expect(card(component)).toContainText(golden.footerLabel!);
  const details = component.getByLabel('Details');
  await expect(details).toContainText(golden.foundLabel!);
  await expect(details).toContainText(golden.peopleLabel!);
});

test('Card_ShouldShowNothingNew for a server recording, not found on phone', async ({
  mount,
  page,
}) => {
  await serve(page, 'speakers');
  const component = await mount(<SpeakersStory />, route);

  await expect(card(component)).toContainText('Speakers · 4');
  await expect(card(component)).not.toContainText('Found on phone');
  await expect(card(component)).not.toContainText('Identify again runs on your server');
  await expect(component.getByLabel('Details')).not.toContainText('People');
});

test('Dialog_ShouldStartAtPeopleCount (identify again people)', async ({ mount, page }) => {
  const posted = await serve(page, 'speakers-phone');
  const golden = readGolden('speakers-phone');
  const component = await mount(<SpeakersStory />, route);
  await card(component).getByRole('button', { name: 'Identify again' }).click();

  const dialog = component.getByRole('dialog', { name: 'Identify speakers again on your server' });
  await expect(dialog.getByLabel('People')).toHaveValue(String(golden.speakers.peopleCount));
  await dialog.getByRole('button', { name: 'Identify speakers' }).click();
  await expect
    .poll(() => posted)
    .toEqual([{ keepFixes: true, expectedSpeakers: golden.speakers.peopleCount }]);
});
