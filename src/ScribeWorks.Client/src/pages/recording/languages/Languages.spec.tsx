import { expect, test } from '@playwright/experimental-ct-react';
import type { Locator } from 'playwright';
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

const trigger = (c: Locator) => c.getByRole('button', { name: 'English, Thai', exact: true });
const popup = (c: Locator) => c.getByRole('group', { name: 'Languages', exact: true });

async function expectContent(c: Locator) {
  const pop = popup(c);
  await expect(pop.getByText('EN + TH', { exact: true })).toBeVisible();
  await expect(pop.getByText('0:00', { exact: true })).toBeVisible();
  await expect(pop.getByText('12:47', { exact: true })).toBeVisible();
  await expect(pop.getByText(golden.lengthLabel, { exact: true })).toBeVisible();
  await expect(
    pop.getByText('Heard: English 81% · Thai 19% of the words.', { exact: true }),
  ).toBeVisible();
  await expect(pop.getByText('The summary is in English.', { exact: true })).toBeVisible();
}

test('languages: the label, two tags, closed until opened', async ({ mount, page }) => {
  const component = await open(mount, page, golden);
  await expect(trigger(component)).toHaveAttribute('aria-expanded', 'false');
  await expect(popup(component)).toHaveCount(0);
  await expect(component.getByRole('img', { name: 'Thai' })).toHaveCount(2);
  await expect(component.getByText('TH', { exact: true })).toHaveCount(2);
});

test('the pop-up opens on hover and closes when the pointer leaves', async ({ mount, page }) => {
  const component = await open(mount, page, golden);
  await trigger(component).hover();
  await expect(trigger(component)).toHaveAttribute('aria-expanded', 'true');
  await expectContent(component);
  // Moving from the label into the pop-up keeps it open.
  await popup(component).hover();
  await expect(popup(component)).toBeVisible();
  await page.mouse.move(5, 600);
  await expect(popup(component)).toHaveCount(0);
});

test('the pop-up opens on keyboard focus and Escape closes it', async ({ mount, page }) => {
  const component = await open(mount, page, golden);
  await trigger(component).focus();
  await expectContent(component);
  await page.keyboard.press('Escape');
  await expect(popup(component)).toHaveCount(0);
});

test('a click opens the pop-up and stays; a click outside closes it', async ({ mount, page }) => {
  const component = await open(mount, page, golden);
  await trigger(component).click();
  await page.mouse.move(5, 600);
  await expectContent(component);
  await page.mouse.click(5, 600);
  await expect(popup(component)).toHaveCount(0);
});

test('one language for the whole recording: its name and no bar', async ({ mount, page }) => {
  const recording = {
    ...golden,
    languages: {
      label: 'Thai',
      mixed: false,
      heardLabel: null,
      mainLabel: 'Thai',
      spans: [{ fromMs: 0, timeLabel: '0:00', label: 'Thai only', shortLabel: 'TH' }],
    },
  };
  const component = await open(mount, page, recording);
  await component.getByRole('button', { name: 'Thai', exact: true }).click();
  const pop = popup(component);
  await expect(pop.getByText('Thai only', { exact: true })).toBeVisible();
  await expect(pop.getByTestId('language-spans')).toHaveCount(0);
  await expect(pop.getByText('The summary is in Thai.', { exact: true })).toBeVisible();
});

test("languages null: no button, today's language text", async ({ mount, page }) => {
  const component = await open(mount, page, { ...golden, languages: null });
  await expect(component.getByText('en', { exact: true })).toBeVisible();
  await expect(component.getByRole('button', { name: 'English, Thai' })).toHaveCount(0);
  await expect(popup(component)).toHaveCount(0);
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
  await expect(component.getByRole('img', { name: 'Thai' })).toHaveCount(2);
  await trigger(component).hover();
  await expectContent(component);
});

test('phone width: the pop-up stays inside the window and its labels do not overlap', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const component = await open(mount, page, golden);
  await trigger(component).click();
  await expectContent(component);
  const box = await popup(component).boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(360);
  const ticks = await popup(component)
    .locator('[aria-hidden="true"] span')
    .evaluateAll((els: Element[]) => els.map((e) => e.getBoundingClientRect().toJSON()));
  for (let i = 1; i < ticks.length; i++)
    expect(ticks[i - 1].right).toBeLessThanOrEqual(ticks[i].left);
});

test('12 short stretches do not overflow the pop-up and keep the labels apart', async ({
  mount,
  page,
}) => {
  const spans = Array.from({ length: 12 }, (_, i) => ({
    fromMs: i * 300000,
    timeLabel: `${i * 5}:00`,
    label: i % 2 ? 'English only' : 'English and Thai',
    shortLabel: i % 2 ? 'EN' : 'EN + TH',
  }));
  const recording = {
    ...golden,
    durationMs: 3600000,
    lengthLabel: '1:00:00',
    languages: { ...golden.languages!, spans },
  };
  await page.setViewportSize({ width: 360, height: 800 });
  const component = await open(mount, page, recording);
  await trigger(component).click();
  const pop = popup(component);
  await expect(pop.getByTestId('language-spans').locator('li')).toHaveCount(12);
  const overflow = await pop.evaluate((el: HTMLElement) => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const bar = await pop.getByTestId('language-spans').boundingBox();
  const box = await pop.boundingBox();
  expect(bar!.x + bar!.width).toBeLessThanOrEqual(box!.x + box!.width);
  const ticks = await pop
    .locator('[aria-hidden="true"] span')
    .evaluateAll((els: Element[]) => els.map((e) => e.getBoundingClientRect().toJSON()));
  for (let i = 1; i < ticks.length; i++)
    expect(ticks[i - 1].right).toBeLessThanOrEqual(ticks[i].left);
  await expect(pop.getByText('1:00:00', { exact: true })).toBeVisible();
});

test('an English-first recording: the first stretch is green, a mixed one blue', async ({
  mount,
  page,
}) => {
  const recording = {
    ...golden,
    languages: {
      ...golden.languages!,
      spans: [
        { fromMs: 0, timeLabel: '0:00', label: 'English only', shortLabel: 'EN' },
        { fromMs: 767000, timeLabel: '12:47', label: 'English and Thai', shortLabel: 'EN + TH' },
      ],
    },
  };
  const component = await open(mount, page, recording);
  await trigger(component).click();
  const items = popup(component).getByTestId('language-spans').locator('li');
  await expect(items.nth(0)).toHaveClass(/bg-ok-soft/);
  await expect(items.nth(1)).toHaveClass(/bg-info-soft/);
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
