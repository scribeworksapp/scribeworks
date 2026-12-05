import { expect, test } from '@playwright/experimental-ct-react';
import { RecordingPageStory } from './RecordingPageStory';
import { readFileSync } from 'node:fs';
import type { RecordingPage } from '../api/recordingsTypes';
import { summaryTestIds } from './recording/summary/testIds';

const golden = JSON.parse(
  readFileSync(
    new URL('../../../contracts/recordings/recording-page.json', import.meta.url),
    'utf8',
  ),
) as RecordingPage;

const id = golden.id;
const route = { hooksConfig: { route: `/recordings/${id}` } };

for (const scheme of ['light', 'dark'] as const) {
  test(`recording: transcript from golden (${scheme})`, async ({ mount, page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.route(`**/api/recordings/${id}`, (r) => r.fulfill({ json: golden }));
    const component = await mount(<RecordingPageStory />, route);

    await expect(component.getByRole('heading', { name: golden.title })).toBeVisible();
    await expect(component.getByText(golden.segments[0].text)).toBeVisible();
    await expect(component.getByLabel('Details')).toContainText(golden.engine);
    await expect(component).toHaveScreenshot(`recording-${scheme}.png`);
  });
}

test('RecordingPage: summary card sits above the transcript', async ({ mount, page }) => {
  const ready = JSON.parse(
    readFileSync(
      new URL('../../../contracts/summaries/summary-card-ready.json', import.meta.url),
      'utf8',
    ),
  ) as RecordingPage['summary'];
  await page.route(`**/api/recordings/${id}`, (r) =>
    r.fulfill({ json: { ...golden, summary: ready } }),
  );
  const component = await mount(<RecordingPageStory />, route);

  const card = component.getByTestId(summaryTestIds.card);
  const transcript = component.getByRole('region', { name: 'Transcript' });
  await expect(card).toBeVisible();
  for (const piece of ['header', 'body', 'stateView'] as const) {
    await expect(card.getByTestId(summaryTestIds[piece])).toBeAttached();
  }
  await expect(component.getByTestId(summaryTestIds.details)).toBeAttached();
  const cardBox = await card.boundingBox();
  const transcriptBox = await transcript.boundingBox();
  expect(cardBox!.y + cardBox!.height).toBeLessThanOrEqual(transcriptBox!.y);
});

test('recording: click line seeks audio', async ({ mount, page }) => {
  await page.route(`**/api/recordings/${id}`, (r) => r.fulfill({ json: golden }));
  const component = await mount(<RecordingPageStory />, route);

  await component.getByText(golden.segments[1].text).click();

  const time = await component.locator('audio').evaluate((a: HTMLAudioElement) => a.currentTime);
  expect(time).toBeCloseTo(golden.segments[1].startMs / 1000, 1);
  await expect(component.locator('li[aria-current="true"]')).toContainText(golden.segments[1].text);
});

test('recording: find steps through matches', async ({ mount, page }) => {
  await page.route(`**/api/recordings/${id}`, (r) => r.fulfill({ json: golden }));
  const component = await mount(<RecordingPageStory />, route);
  const word = 'the';
  const total = golden.segments.reduce(
    (n, s) => n + s.text.toLowerCase().split(word).length - 1,
    0,
  );

  await component.getByLabel('Find in transcript').fill(word);
  await expect(component.getByText(`1 of ${total}`)).toBeVisible();
  await component.getByRole('button', { name: 'Next match' }).click();
  await expect(component.getByText(`2 of ${total}`)).toBeVisible();
  await expect(component.locator('mark[data-active="true"]')).toHaveCount(1);
});

test('recording: rename saves', async ({ mount, page }) => {
  await page.route(`**/api/recordings/${id}`, (r) =>
    r.request().method() === 'PATCH'
      ? r.fulfill({ json: { ...golden, title: 'Roadmap sync' } })
      : r.fulfill({ json: golden }),
  );
  const component = await mount(<RecordingPageStory />, route);

  await component.getByRole('button', { name: 'Rename' }).click();
  await component.getByLabel('Title').fill('Roadmap sync');
  const request = page.waitForRequest((r) => r.method() === 'PATCH');
  await component.getByRole('button', { name: 'Save' }).click();

  expect((await request).postDataJSON()).toEqual({ title: 'Roadmap sync' });
  await expect(component.getByRole('heading', { name: 'Roadmap sync' })).toBeVisible();
});

test('recording: rename failure keeps old title', async ({ mount, page }) => {
  await page.route(`**/api/recordings/${id}`, (r) =>
    r.request().method() === 'PATCH'
      ? r.fulfill({ status: 400, json: { error: 'Title is required' } })
      : r.fulfill({ json: golden }),
  );
  const component = await mount(<RecordingPageStory />, route);

  await component.getByRole('button', { name: 'Rename' }).click();
  await component.getByLabel('Title').fill('x');
  await component.getByRole('button', { name: 'Save' }).click();

  await expect(component.getByRole('alert')).toHaveText('Title is required');
  await component.getByRole('button', { name: 'Cancel' }).click();
  await expect(component.getByRole('heading', { name: golden.title })).toBeVisible();
});

test('recording: download menu links', async ({ mount, page }) => {
  await page.route(`**/api/recordings/${id}`, (r) => r.fulfill({ json: golden }));
  const component = await mount(<RecordingPageStory />, route);

  await component.getByRole('button', { name: /Download/ }).click();

  await expect(component.getByRole('menuitem', { name: 'Audio' })).toHaveAttribute(
    'href',
    `/api/recordings/${id}/audio?download=1`,
  );
  for (const format of ['txt', 'md', 'srt', 'vtt']) {
    await expect(
      component.getByRole('menuitem', { name: `Transcript .${format}` }),
    ).toHaveAttribute('href', `/api/recordings/${id}/transcript?format=${format}`);
  }
});

test('recording: delete asks then returns to list', async ({ mount, page }) => {
  let deleted = false;
  await page.route(`**/api/recordings/${id}`, (r) => {
    if (r.request().method() === 'DELETE') {
      deleted = true;
      return r.fulfill({ status: 204 });
    }
    return r.fulfill({ json: golden });
  });
  const component = await mount(<RecordingPageStory />, route);

  await component.getByRole('button', { name: 'Delete recording' }).click();
  expect(deleted).toBe(false);
  await component.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();

  await expect(component.getByText('Recordings list')).toBeVisible();
  expect(deleted).toBe(true);
});

test('recording: no audio shows kept on phone', async ({ mount, page }) => {
  await page.route(`**/api/recordings/${id}`, (r) =>
    r.fulfill({ json: { ...golden, audioUrl: null, audioLabel: null } }),
  );
  const component = await mount(<RecordingPageStory />, route);

  await expect(component.getByText('Audio kept on the phone').first()).toBeVisible();
  await expect(component.locator('audio')).toHaveCount(0);
});

test('recording: not found', async ({ mount, page }) => {
  await page.route(`**/api/recordings/${id}`, (r) =>
    r.fulfill({ status: 404, json: { error: 'Not found' } }),
  );
  const component = await mount(<RecordingPageStory />, route);

  await expect(component.getByText("This recording isn't here")).toBeVisible();
  await expect(component.getByRole('link', { name: 'Back to recordings' })).toHaveAttribute(
    'href',
    '/',
  );
});

test('recording: chosen speed survives a source reload', async ({ mount, page }) => {
  await page.route(`**/api/recordings/${id}`, (r) => r.fulfill({ json: golden }));
  const component = await mount(<RecordingPageStory />, route);

  await component.getByRole('button', { name: 'Playback speed' }).click();
  await expect(component.getByRole('button', { name: 'Playback speed' })).toHaveText('1.5x');
  const rate = await component.locator('audio').evaluate(async (a: HTMLAudioElement) => {
    a.dispatchEvent(new Event('loadedmetadata'));
    a.playbackRate = 1;
    a.dispatchEvent(new Event('loadedmetadata'));
    return a.playbackRate;
  });
  expect(rate).toBe(1.5);
});
