import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright';
import type { RecordingPage, SpeakerNames } from '../../../api/recordingsTypes';
import { goldenFile, goldenRecordingId } from './goldens';
import { SpeakersStory } from './SpeakersStory';
import { testIds } from './testIds';

const read = <T,>(file: string) =>
  JSON.parse(
    readFileSync(new URL(`../../../../../contracts/${file}`, import.meta.url), 'utf8'),
  ) as T;
const golden = read<RecordingPage>(goldenFile('speakers'));
const suggestionsGolden = read<SpeakerNames>('speakers/speaker-names.json');
const route = { hooksConfig: { route: `/recordings/${goldenRecordingId}` } };
const unnamed = golden.speakers.rows.find((r) => r.name === null)!;
const mara = golden.speakers.rows.find((r) => r.name === 'Mara Okafor')!;
const patchPath = (id: string) => `**/api/recordings/${goldenRecordingId}/speakers/${id}`;

// Serves the recording and the suggestions; records every PATCH and answers it with status/body.
async function serve(
  page: Page,
  patch: { status: number; json: unknown } = { status: 200, json: golden },
) {
  const queries: string[] = [];
  const patched: unknown[] = [];
  await page.route(`**/api/recordings/${goldenRecordingId}`, (r) =>
    r.request().method() === 'GET' ? r.fulfill({ json: golden }) : r.fallback(),
  );
  await page.route('**/api/speaker-names*', (r) => {
    const q = new URL(r.request().url()).searchParams.get('q') ?? '';
    queries.push(q);
    const names = suggestionsGolden.names.filter((n) =>
      n.name.toLowerCase().startsWith(q.toLowerCase()),
    );
    return r.fulfill({ json: { names } });
  });
  await page.route(patchPath('*'), (r) => {
    patched.push(r.request().postDataJSON());
    return r.fulfill({ status: patch.status, json: patch.json });
  });
  return { queries, patched };
}

async function open(component: Locator, speakerId: string) {
  await component
    .getByTestId(testIds.speakersCard)
    .locator(`[data-speaker-id="${speakerId}"]`)
    .getByRole('button', { name: 'Name…' })
    .click();
  return component.getByRole('dialog');
}

test('Name_ShouldPlayEachSampleAndShowItsWords', async ({ mount, page }) => {
  await serve(page);
  const component = await mount(<SpeakersStory />, route);
  await component.locator('audio').evaluate((a: HTMLAudioElement) => {
    a.play = () => Promise.resolve();
  });
  const dialog = await open(component, unnamed.id);

  await expect(dialog).toContainText(unnamed.samples[0].text);
  await dialog.getByRole('button', { name: 'Play sample' }).click();
  expect(
    await component.locator('audio').evaluate((a: HTMLAudioElement) => a.currentTime),
  ).toBeCloseTo(unnamed.samples[0].startMs / 1000, 1);
  await expect(dialog).toContainText('Sample 1 of 1');
});

test('Name_ShouldSuggestNamesAsYouType', async ({ mount, page }) => {
  const { queries } = await serve(page);
  const component = await mount(<SpeakersStory />, route);
  const dialog = await open(component, unnamed.id);

  for (const suggestion of suggestionsGolden.names)
    await expect(dialog).toContainText(
      suggestion.usedLabel === '1 recording' ? 'Dev Patel' : suggestion.name,
    );
  await expect(dialog).toContainText('6 recordings');
  await dialog.getByPlaceholder('Or type a name').fill('Le');
  await expect.poll(() => queries).toContain('Le');
  await expect(dialog.getByRole('button', { name: /Lena Fischer/ })).toBeVisible();
  await expect(dialog.getByRole('button', { name: /Mara Okafor/ })).toHaveCount(0);
  await expect(dialog).not.toContainText('voice');
});

test('Name_WhenASuggestionIsAlreadyASpeakerHere_ShouldOfferMergeInstead', async ({
  mount,
  page,
}) => {
  await serve(page);
  const component = await mount(<SpeakersStory />, route);
  const dialog = await open(component, unnamed.id);

  await expect(dialog).toContainText(`Already Speaker ${mara.number} here`);
  await dialog.getByRole('button', { name: 'Merge instead' }).first().click();
  await expect(component.getByTestId(testIds.mergeDialog)).toHaveAttribute(
    'data-speaker-id',
    unnamed.id,
  );
  await expect(component.getByTestId(testIds.nameDialog)).toHaveCount(0);
});

test('Name_Save_ShouldPatchAndApplyTheView', async ({ mount, page }) => {
  const renamed = structuredClone(golden);
  renamed.speakers.rows.find((r) => r.id === unnamed.id)!.name = 'Lena Fischer';
  renamed.speakers.rows.find((r) => r.id === unnamed.id)!.label = 'Lena Fischer';
  const { patched } = await serve(page, { status: 200, json: renamed });
  const component = await mount(<SpeakersStory />, route);
  const dialog = await open(component, unnamed.id);

  await dialog
    .getByRole('button', { name: /Lena Fischer/ })
    .first()
    .click();
  const save = dialog.getByRole('button', { name: 'Name Lena Fischer' });
  await expect(dialog).toContainText(`Names ${unnamed.lines} lines · ${unnamed.talkLabel}`);
  await save.click();

  await expect.poll(() => patched).toEqual([{ name: 'Lena Fischer' }]);
  await expect(dialog).toHaveCount(0);
  await expect(component.getByTestId(testIds.speakersCard)).toContainText('Lena Fischer');
});

test('Name_WhenBlankOrTooLong_ShouldNotSend', async ({ mount, page }) => {
  const { patched } = await serve(page);
  const component = await mount(<SpeakersStory />, route);
  const dialog = await open(component, unnamed.id);
  const field = dialog.getByPlaceholder('Or type a name');

  await field.fill('   ');
  await expect(dialog.getByRole('button', { name: 'Name', exact: true })).toBeDisabled();
  await field.press('Enter');
  await field.fill('x'.repeat(101));
  await expect(dialog.getByRole('alert')).toContainText('100');
  await field.press('Enter');

  await page.waitForTimeout(300);
  expect(patched).toHaveLength(0);
});

for (const [status, error] of [
  [409, 'speakers_busy'],
  [400, 'invalid_request'],
] as const) {
  test(`Name_WhenTheServerSays${status}_ShouldShowAMessageInWordsAndStayOpen`, async ({
    mount,
    page,
  }) => {
    const { patched } = await serve(page, { status, json: { error } });
    const component = await mount(<SpeakersStory />, route);
    const dialog = await open(component, unnamed.id);

    await dialog.getByPlaceholder('Or type a name').fill('Tomas');
    await dialog.getByRole('button', { name: 'Name Tomas' }).click();

    await expect(dialog.getByRole('alert')).not.toContainText(error);
    await expect(dialog.getByRole('alert')).not.toBeEmpty();
    expect(patched).toHaveLength(1);
    await expect(dialog).toBeVisible();
  });
}

test('Name_WhenRenaming_ShouldStartWithTheCurrentName', async ({ mount, page }) => {
  await serve(page);
  const component = await mount(<SpeakersStory />, route);
  const item = component
    .getByTestId(testIds.speakersCard)
    .locator(`[data-speaker-id="${mara.id}"]`);
  await item.hover();
  await item.getByRole('button', { name: 'Actions for Mara Okafor' }).click();
  await item.getByRole('menuitem', { name: 'Rename' }).click();

  const dialog = component.getByRole('dialog');
  await expect(dialog.getByPlaceholder('Or type a name')).toHaveValue('Mara Okafor');
});

test('Dialog_ShouldTrapFocusCloseOnEscapeAndReturnFocus', async ({ mount, page }) => {
  await serve(page);
  const component = await mount(<SpeakersStory />, route);
  const opener = component
    .getByTestId(testIds.speakersCard)
    .locator(`[data-speaker-id="${unnamed.id}"]`)
    .getByRole('button', { name: 'Name…' });
  await opener.focus();
  await opener.click();
  const dialog = component.getByRole('dialog');
  await expect(dialog.getByPlaceholder('Or type a name')).toBeFocused();

  for (let i = 0; i < 30; i++) {
    await page.keyboard.press('Tab');
    expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
});
