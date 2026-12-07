import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright';
import type { RecordingPage } from '../../../api/recordingsTypes';
import { ShellProbeStory } from './ShellProbe';
import { goldenFile, goldenRecordingId, type GoldenName } from './goldens';
import { SpeakersStory } from './SpeakersStory';
import { testIds } from './testIds';

function readGolden(name: GoldenName): RecordingPage {
  return JSON.parse(
    readFileSync(new URL(`../../../../../contracts/${goldenFile(name)}`, import.meta.url), 'utf8'),
  ) as RecordingPage;
}

const route = { hooksConfig: { route: `/recordings/${goldenRecordingId}` } };
const done = readGolden('speakers');
const running = readGolden('identifying');
const unnamed = done.speakers.rows.find((row) => row.name === null)!; // Speaker 4: 6 lines, 11:40
const joel = done.speakers.rows.find((row) => row.name === 'Joel')!; // 9:05
const mara = done.speakers.rows.find((row) => row.name === 'Mara Okafor')!; // 7:52
const mergePath = `**/api/recordings/${goldenRecordingId}/speakers/${unnamed.id}/merge`;

async function serve(page: Page) {
  await page.route(`**/api/recordings/${goldenRecordingId}`, (r) =>
    r.request().method() === 'GET' ? r.fulfill({ json: done }) : r.fallback(),
  );
}

async function openMerge(component: Locator) {
  const item = component
    .getByTestId(testIds.speakersCard)
    .locator(`[data-speaker-id="${unnamed.id}"]`);
  await item.hover();
  await item.getByRole('button', { name: `Actions for ${unnamed.label}` }).click();
  await item.getByRole('menuitem', { name: 'Merge into…' }).click();
  return component.getByTestId(testIds.mergeDialog);
}

test('Merge_ShouldListTheOtherSpeakersWithTalkTime', async ({ mount, page }) => {
  await serve(page);
  const component = await mount(<SpeakersStory />, route);
  const dialog = await openMerge(component);

  await expect(dialog.getByRole('heading', { name: `Merge ${unnamed.label} into…` })).toBeVisible();
  const options = dialog.getByRole('radio');
  await expect(options).toHaveCount(done.speakers.rows.length - 1);
  for (const row of done.speakers.rows.filter((r) => r.id !== unnamed.id)) {
    const option = dialog
      .locator('label', { has: page.getByRole('radio') })
      .filter({ hasText: row.label });
    await expect(option).toContainText(row.talkLabel);
  }
  await expect(dialog).not.toContainText(`${unnamed.label} · ${unnamed.talkLabel}`);
  await expect(dialog).toContainText('You can undo this for 10 seconds.');
});

test('Merge_PickATarget_ShouldPreviewLinesTimeAndTheNewTalkTime', async ({ mount, page }) => {
  await serve(page);
  const component = await mount(<SpeakersStory />, route);
  const dialog = await openMerge(component);
  const preview = dialog.getByTestId(testIds.mergePreview);

  await expect(preview).toContainText(
    `${unnamed.lines} lines · ${unnamed.talkLabel} move to ${joel.label}.`,
  );
  await expect(preview).toContainText('talk time becomes 20:45');
  await expect(dialog.getByRole('button', { name: `Merge into ${joel.label}` })).toBeVisible();

  await dialog.getByRole('radio', { name: new RegExp(mara.label) }).check();

  await expect(preview).toContainText(`move to ${mara.label}.`);
  await expect(preview).toContainText('talk time becomes 19:32');
  await expect(dialog.getByRole('button', { name: `Merge into ${mara.label}` })).toBeVisible();
  await expect(dialog).not.toContainText('action items');
});

test('Merge_ShouldPlayASampleOfTheSpeakerBeingMerged', async ({ mount, page }) => {
  await serve(page);
  const component = await mount(<SpeakersStory />, route);
  await component.locator('audio').evaluate((a: HTMLAudioElement) => {
    a.play = () => Promise.resolve();
  });
  const dialog = await openMerge(component);
  const sample = unnamed.samples[0];

  await expect(dialog).toContainText(sample.text);
  await dialog.getByRole('button', { name: `Play a sample of ${unnamed.label}` }).click();

  expect(
    await component.locator('audio').evaluate((a: HTMLAudioElement) => a.currentTime),
  ).toBeCloseTo(sample.startMs / 1000, 1);
});

test('Merge_Confirm_ShouldPostApplyCloseAndCallMerged', async ({ mount, page }) => {
  await serve(page);
  const posted: unknown[] = [];
  await page.route(mergePath, (r) => {
    posted.push(r.request().postDataJSON());
    return r.fulfill({ json: readGolden('one-speaker') });
  });
  const component = await mount(<SpeakersStory />, route);
  const dialog = await openMerge(component);

  await dialog.getByRole('radio', { name: new RegExp(mara.label) }).check();
  await dialog.getByRole('button', { name: `Merge into ${mara.label}` }).click();

  await expect.poll(() => posted).toEqual([{ intoSpeakerId: mara.id }]);
  await expect(dialog).toHaveCount(0);
  await expect(component.getByTestId(testIds.speakersCard)).toContainText('One speaker');
  await expect(component.getByTestId(testIds.undoMergeToast)).toHaveAttribute(
    'data-speaker-id',
    unnamed.id,
  );
});

for (const [status, error, words] of [
  [409, 'speakers_busy', 'being identified'],
  [400, 'invalid_request', 'can’t be merged'],
  [500, 'Server error', 'Couldn’t merge'],
] as const) {
  test(`Merge_WhenTheServerSays409Or400_ShouldShowAMessageInWordsAndStayOpen (${status})`, async ({
    mount,
    page,
  }) => {
    await serve(page);
    await page.route(mergePath, (r) => r.fulfill({ status, json: { error } }));
    const component = await mount(<SpeakersStory />, route);
    const dialog = await openMerge(component);

    await dialog.getByRole('button', { name: /^Merge into/ }).click();

    await expect(dialog.getByRole('alert')).toContainText(words);
    await expect(dialog.getByRole('alert')).not.toContainText(error);
    await expect(dialog).toBeVisible();
    await expect(component.getByTestId(testIds.undoMergeToast)).toHaveCount(0);
    await expect(dialog.getByRole('button', { name: /^Merge into/ })).toBeEnabled();
  });
}

test('Dialog_ShouldTrapFocusCloseOnEscapeAndReturnFocusToTheOpener', async ({ mount, page }) => {
  const component = await mount(<ShellProbeStory recording={done} next={running} />);
  const opener = component.getByRole('button', { name: 'Open merge' });
  await opener.click();
  const dialog = component.getByTestId(testIds.mergeDialog);
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute('aria-modal', 'true');

  const inside = () => dialog.evaluate((d) => d.contains(document.activeElement));
  expect(await inside()).toBe(true);
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    expect(await inside()).toBe(true);
  }
  await page.keyboard.press('Shift+Tab');
  expect(await inside()).toBe(true);

  await page.keyboard.press('Escape');

  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test('Merge_ShouldShowAForkIconAndTheSourceAvatarAndAMonoSampleLabel', async ({ mount, page }) => {
  await serve(page);
  const component = await mount(<SpeakersStory />, route);
  const dialog = await openMerge(component);

  await expect(dialog.getByRole('heading').getByTestId('merge-fork-icon')).toBeVisible();
  const label = dialog.getByTestId('sample-label');
  await expect(label).toHaveClass(/font-mono/);
  await expect(
    label.locator('xpath=../..').getByRole('img', { name: unnamed.label }),
  ).toBeVisible();
});
