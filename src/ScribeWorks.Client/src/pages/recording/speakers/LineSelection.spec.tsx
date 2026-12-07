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
const done = readGolden('speakers');
const movePath = `**/api/recordings/${goldenRecordingId}/segments/move`;
const mara = done.speakers.rows.find((row) => row.name === 'Mara Okafor')!;
const [first, second, third] = done.segments;

async function serve(page: Page, view: RecordingPage = done) {
  await page.route(`**/api/recordings/${goldenRecordingId}`, (r) =>
    r.request().method() === 'GET' ? r.fulfill({ json: view }) : r.fallback(),
  );
}

const box = (component: Locator, index: number) =>
  component.getByRole('checkbox', { name: `Select line ${index}` });

test('Select_ClickThenShiftClick_ShouldShowCountAndSpan', async ({ mount, page }) => {
  await serve(page);
  const component = await mount(<SpeakersStory />, route);

  await box(component, first.index).click({ force: true });
  await expect(component.getByTestId(testIds.selectionBar)).toContainText('1 line');
  await box(component, third.index).click({ force: true, modifiers: ['Shift'] });

  const bar = component.getByTestId(testIds.selectionBar);
  await expect(bar).toContainText('3 lines');
  await expect(bar).toContainText('00:13:48–00:14:12');
  await expect(box(component, second.index)).toBeChecked();
});

test('Move_ToASpeaker_ShouldPostIndexesApplyAndClear', async ({ mount, page }) => {
  await serve(page);
  const posted: unknown[] = [];
  await page.route(movePath, (r) => {
    posted.push(r.request().postDataJSON());
    return r.fulfill({ json: readGolden('one-speaker') });
  });
  const component = await mount(<SpeakersStory />, route);
  await box(component, first.index).click({ force: true });
  await box(component, second.index).click({ force: true });

  const bar = component.getByTestId(testIds.selectionBar);
  await bar.getByRole('button', { name: 'Move to ▾' }).click();
  await bar.getByRole('menuitem', { name: mara.label }).click();

  await expect
    .poll(() => posted)
    .toEqual([{ indexes: [first.index, second.index], toSpeakerId: mara.id }]);
  await expect(component.getByTestId(testIds.speakersCard)).toContainText('One speaker');
  await expect(bar.getByRole('button', { name: 'Move to ▾' })).toHaveCount(0);
});

test('Move_ToANewSpeaker_ShouldSendNull', async ({ mount, page }) => {
  await serve(page);
  const posted: unknown[] = [];
  await page.route(movePath, (r) => {
    posted.push(r.request().postDataJSON());
    return r.fulfill({ json: done });
  });
  const component = await mount(<SpeakersStory />, route);
  await box(component, first.index).click({ force: true });

  const bar = component.getByTestId(testIds.selectionBar);
  await bar.getByRole('button', { name: 'Move to ▾' }).click();
  await bar.getByRole('menuitem', { name: /New speaker/ }).click();

  await expect.poll(() => posted).toEqual([{ indexes: [first.index], toSpeakerId: null }]);
});

test('Move_Play_ShouldPlayTheSelectedSpan', async ({ mount, page }) => {
  await serve(page);
  const component = await mount(<SpeakersStory />, route);
  await component.locator('audio').evaluate((a: HTMLAudioElement) => {
    a.play = () => Promise.resolve();
  });
  await box(component, second.index).click({ force: true });

  await component.getByTestId(testIds.selectionBar).getByRole('button', { name: 'Play' }).click();

  expect(
    await component.locator('audio').evaluate((a: HTMLAudioElement) => a.currentTime),
  ).toBeCloseTo(second.startMs / 1000, 1);
});

test('Select_Escape_ShouldClear', async ({ mount, page }) => {
  await serve(page);
  const component = await mount(<SpeakersStory />, route);
  await box(component, first.index).click({ force: true });
  await expect(component.getByTestId(testIds.selectionBar)).toContainText('1 line');

  await page.keyboard.press('Escape');

  await expect(box(component, first.index)).not.toBeChecked();
  await expect(component.getByRole('region', { name: 'Selected lines' })).toHaveCount(0);
});

test('Select_ClickingALinesText_ShouldStillSeek', async ({ mount, page }) => {
  await serve(page);
  const component = await mount(<SpeakersStory />, route);
  await component.locator('audio').evaluate((a: HTMLAudioElement) => {
    a.play = () => Promise.resolve();
  });

  await component.getByText(second.text).click();

  expect(
    await component.locator('audio').evaluate((a: HTMLAudioElement) => a.currentTime),
  ).toBeCloseTo(second.startMs / 1000, 1);
  await expect(component.getByRole('region', { name: 'Selected lines' })).toHaveCount(0);
});

test('Move_WhenTheServerSays409_ShouldShowAMessageInWordsAndKeepTheSelection', async ({
  mount,
  page,
}) => {
  await serve(page);
  await page.route(movePath, (r) => r.fulfill({ status: 409, json: { error: 'speakers_busy' } }));
  const component = await mount(<SpeakersStory />, route);
  await box(component, first.index).click({ force: true });

  const bar = component.getByTestId(testIds.selectionBar);
  await bar.getByRole('button', { name: 'Move to ▾' }).click();
  await bar.getByRole('menuitem', { name: mara.label }).click();

  await expect(bar.getByRole('alert')).toContainText('being identified');
  await expect(bar.getByRole('alert')).not.toContainText('speakers_busy');
  await expect(box(component, first.index)).toBeChecked();
});

test('Select_WhenNotDone_ShouldOfferNoCheckboxes', async ({ mount, page }) => {
  await serve(page, readGolden('identifying'));
  const component = await mount(<SpeakersStory />, route);

  await expect(component.getByRole('checkbox', { name: /^Select line/ })).toHaveCount(0);
});

test('Select_FromTheKeyboard_ShouldTickAndMove', async ({ mount, page }) => {
  await serve(page);
  const component = await mount(<SpeakersStory />, route);

  await box(component, first.index).focus();
  await page.keyboard.press('Space');

  const bar = component.getByTestId(testIds.selectionBar);
  await expect(bar).toContainText('1 line');
  await bar.getByRole('button', { name: 'Move to ▾' }).focus();
  await page.keyboard.press('Enter');
  await expect(bar.getByRole('menuitem', { name: mara.label })).toBeVisible();
  await expect(bar.getByRole('button', { name: 'Clear selection' })).toBeVisible();
});

test('Select_AsAViewer_ShouldOfferNoCheckboxesAndNoSelectionBar', async ({ mount, page }) => {
  await serve(page, { ...done, access: 'viewer' });
  const component = await mount(<SpeakersStory />, route);

  await expect(component.getByTestId(testIds.turnHeader).first()).toBeVisible();
  await expect(component.getByRole('checkbox', { name: /^Select line/ })).toHaveCount(0);
  await expect(component.getByRole('region', { name: 'Selected lines' })).toHaveCount(0);
});

test('Move_Menu_ShouldHaveAHeadingAndANewSpeakerItem', async ({ mount, page }) => {
  await serve(page);
  const component = await mount(<SpeakersStory />, route);
  await box(component, first.index).click({ force: true });
  await box(component, second.index).click({ force: true });
  await box(component, third.index).click({ force: true });

  const bar = component.getByTestId(testIds.selectionBar);
  await bar.getByRole('button', { name: 'Move to ▾' }).click();

  const menu = bar.getByRole('menu', { name: 'Move 3 lines to' });
  await expect(menu).toContainText('Move 3 lines to');
  await expect(menu.getByRole('menuitem', { name: 'New speaker' })).toBeVisible();
  await expect(menu.getByTestId('new-speaker-icon')).toBeVisible();
  await expect(bar.getByTestId('move-to-icon')).toBeVisible();
  await expect(bar.getByTestId('selection-play-icon')).toBeVisible();
  // The menu stays inside the viewport.
  const box_ = (await menu.boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(box_.y).toBeGreaterThanOrEqual(0);
  expect(box_.y + box_.height).toBeLessThanOrEqual(viewport.height);
});

test('Move_WhenTheServerFails_ShouldShowTheErrorAndKeepTheLinesWhereTheyWere', async ({
  mount,
  page,
}) => {
  await serve(page);
  await page.route(movePath, (r) => r.fulfill({ status: 500, json: { error: 'boom' } }));
  const component = await mount(<SpeakersStory />, route);
  await box(component, first.index).click({ force: true });

  const bar = component.getByTestId(testIds.selectionBar);
  await bar.getByRole('button', { name: 'Move to ▾' }).click();
  await bar.getByRole('menuitem', { name: mara.label }).click();

  await expect(bar.getByRole('alert')).toContainText('Couldn’t move these lines');
  await expect(box(component, first.index)).toBeChecked();
});
