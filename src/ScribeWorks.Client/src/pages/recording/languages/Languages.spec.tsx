import { expect, test } from '@playwright/experimental-ct-react';
import { readFileSync } from 'node:fs';
import type { RecordingPage } from '../../../api/recordingsTypes';
import { RecordingPageStory } from '../../RecordingPageStory';
import { CleanupTranscript } from '../cleanup/CleanupTranscript';
import { loadCleanup } from '../cleanup/testLoad';

const load = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL(`../../../../../contracts/recordings/${name}.json`, import.meta.url),
      'utf8',
    ),
  ) as RecordingPage;
const golden = load('recording-page-languages');
const id = golden.id;
const route = { hooksConfig: { route: `/recordings/${id}` } };

test.beforeEach(async ({ page }) => {
  // The player's audio isn't under test; answer it so nothing is unrouted.
  await page.route(`**/api/recordings/${id}/audio**`, (r) => r.fulfill({ status: 404, body: '' }));
});

async function open(
  mount: Parameters<Parameters<typeof test>[2]>[0]['mount'],
  page: import('playwright').Page,
  recording: RecordingPage,
) {
  await page.route(`**/api/recordings/${id}`, (r) => r.fulfill({ json: { ...recording, id } }));
  const component = await mount(<RecordingPageStory />, route);
  await expect(component.getByRole('heading', { name: recording.title })).toBeVisible();
  return component;
}

test('languages: the label, two tags and the card', async ({ mount, page }) => {
  const component = await open(mount, page, golden);
  await expect(component.getByText('English, Thai', { exact: true })).toBeVisible();
  await expect(component.getByRole('img', { name: 'Thai' })).toHaveCount(2);
  await expect(component.getByText('TH', { exact: true })).toHaveCount(2);
  const card = component.getByLabel('Languages');
  await expect(card.getByText('EN + TH', { exact: true })).toBeVisible();
  await expect(card.getByText('12:47', { exact: true })).toBeVisible();
  await expect(
    card.getByText('Heard: English 81% · Thai 19% of the words.', { exact: true }),
  ).toBeVisible();
  await expect(card.getByText('The summary is in English.', { exact: true })).toBeVisible();
});

test("languages null: no card and today's language text", async ({ mount, page }) => {
  const component = await open(mount, page, { ...golden, languages: null });
  await expect(component.getByText('en', { exact: true })).toBeVisible();
  await expect(component.getByLabel('Languages')).toHaveCount(0);
});

test('a search match in a tagged line still highlights; copying the line leaves the tag out', async ({
  mount,
  page,
}) => {
  const component = await open(mount, page, golden);
  await component.getByLabel('Find in transcript').fill('ผมจะรับเรื่อง');
  const mark = component.locator('mark[data-active="true"]');
  await expect(mark).toHaveText('ผมจะรับเรื่อง');
  const li = mark.locator('xpath=ancestor::li');
  await expect(li.getByRole('img', { name: 'Thai' })).toBeVisible();
  const copied = await li.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    return selection.toString();
  });
  expect(copied).toContain('ผมจะรับเรื่องนี้เอง');
  expect(copied).not.toContain('TH');
});

test('a viewer sees the same', async ({ mount, page }) => {
  const viewer = load('recording-page-viewer');
  const component = await open(mount, page, {
    ...viewer,
    languages: golden.languages,
    segments: golden.segments,
    durationMs: golden.durationMs,
  });
  await expect(component.getByText('English, Thai', { exact: true })).toBeVisible();
  await expect(component.getByRole('img', { name: 'Thai' })).toHaveCount(2);
  await expect(component.getByLabel('Languages')).toBeVisible();
});

test('phone width: the bar labels do not overlap', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const component = await open(mount, page, golden);
  const boxes = await component
    .getByTestId('language-spans')
    .locator('li')
    .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()));
  expect(boxes).toHaveLength(2);
  expect(boxes[0].right).toBeLessThanOrEqual(boxes[1].left + 1);
});

test('clean view: a paragraph is tagged only when all its raw lines are', async ({ mount }) => {
  const ready = loadCleanup('cleanup-ready');
  // Paragraphs are lines 0-1 and line 2.
  const raw = (tags: (string | null)[]) =>
    (ready.segments ?? []).map((s, i) => ({
      index: s.index,
      startMs: s.startMs,
      endMs: s.startMs + 1000,
      timeLabel: s.timeLabel,
      text: s.text,
      speakerId: null,
      languageTag: tags[i],
    }));
  const show = (tags: (string | null)[]) =>
    mount(
      <CleanupTranscript
        cleanup={ready}
        view="clean"
        recordingSegments={raw(tags)}
        playing={-1}
        matches={[]}
        activeMatch={0}
        onSeek={() => undefined}
      />,
    );
  const first = await show(['TH', 'TH', null]);
  const paragraphs = first.getByTestId('cleanup-paragraph');
  await expect(paragraphs.nth(0).getByRole('img', { name: 'Thai' })).toBeVisible();
  await expect(paragraphs.nth(1).getByTestId('language-tag')).toHaveCount(0);
  await first.unmount();
  const mixed = await show(['TH', null, 'TH']);
  const mixedParagraphs = mixed.getByTestId('cleanup-paragraph');
  await expect(mixedParagraphs.nth(0).getByTestId('language-tag')).toHaveCount(0);
  await expect(mixedParagraphs.nth(1).getByRole('img', { name: 'Thai' })).toBeVisible();
});
