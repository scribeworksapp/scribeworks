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

test('Timeline_OnTheSpeakersGolden_ShouldDrawALanePerSpeakerWithItsLabel', async ({ mount }) => {
  const golden = read('speakers');
  const component = await mount(<SpeakersStory golden="speakers" />, route);
  const timeline = component.getByTestId(testIds.speakerTimeline);
  const lanes = timeline.getByRole('listitem');

  await expect(lanes).toHaveCount(golden.speakers.rows.length);
  for (const [i, speaker] of golden.speakers.rows.entries()) {
    const lane = lanes.nth(i);
    await expect(lane).toHaveAttribute(
      'aria-label',
      `${speaker.label}, talks for ${speaker.talkLabel}`,
    );
    await expect(lane).toContainText(speaker.label);
    const turns = golden.speakers.timeline.filter((b) => b.speakerId === speaker.id).length;
    await expect(lane.getByRole('button')).toHaveCount(turns);
    for (const block of golden.speakers.timeline.filter((b) => b.speakerId === speaker.id)) {
      const name = `Play ${speaker.label} from ${block.startLabel}`;
      const button = lane.locator(`button[data-start-ms="${block.startMs}"]`);
      await expect(button).toHaveAttribute('aria-label', name);
      await expect(button).toHaveAttribute('title', name);
    }
  }
});

test('Timeline_ClickABlock_ShouldSeekToItsStart', async ({ mount, page }) => {
  const golden = read('speakers');
  const component = await mount(<SpeakersStory golden="speakers" />, route);
  const block = golden.speakers.timeline[1];

  await component
    .getByTestId(testIds.speakerTimeline)
    .locator(`button[data-start-ms="${block.startMs}"]`)
    .click();

  await expect
    .poll(() =>
      page.locator('audio').evaluate((a: HTMLAudioElement) => Math.round(a.currentTime * 1000)),
    )
    .toBe(block.startMs);
});

test('Timeline_OnManySpeakers_ShouldStayReadable', async ({ mount }) => {
  const golden = read('many-speakers');
  const component = await mount(<SpeakersStory golden="many-speakers" />, route);
  const timeline = component.getByTestId(testIds.speakerTimeline);
  const grey = golden.speakers.rows.find((r) => r.number === 7)!;

  await expect(timeline.getByRole('listitem')).toHaveCount(golden.speakers.rows.length);
  const avatar = timeline
    .getByRole('listitem', { name: new RegExp(`^${grey.label},`) })
    .getByRole('img');
  await expect(avatar).toHaveAttribute('data-tint', '0');
  await expect(avatar).toHaveText('7');

  // Every lane shows: the box grows with the lanes instead of scrolling.
  await expect(timeline).toHaveCSS('overflow-y', 'visible');
  for (const lane of await timeline.getByRole('listitem').all())
    await expect(lane).toBeInViewport();
});

for (const name of ['identifying', 'failed', 'needs-audio', 'none'] as const) {
  test(`Timeline_WhenNotDone_ShouldRenderNothing (${name})`, async ({ mount }) => {
    const component = await mount(<SpeakersStory golden={name} />, route);

    await expect(component.getByText(read(name).segments[0].text)).toBeVisible();
    await expect(component.getByTestId(testIds.speakerTimeline)).toHaveCount(0);
  });
}

for (const state of ['queued', 'running', 'failed'] as const) {
  test(`Timeline_WhenReRunIs_${state}_ShouldKeepShowingTheStoredBlocks`, async ({
    mount,
    page,
  }) => {
    const stored = read('speakers');
    const view = { ...stored, speakers: { ...stored.speakers, state } };
    await page.route(`**/api/recordings/${goldenRecordingId}`, (r) =>
      r.request().method() === 'GET' ? r.fulfill({ json: view }) : r.fallback(),
    );
    const component = await mount(<SpeakersStory />, route);
    const timeline = component.getByTestId(testIds.speakerTimeline);

    await expect(timeline.getByRole('listitem')).toHaveCount(stored.speakers.rows.length);
    await expect(timeline.getByRole('button')).toHaveCount(stored.speakers.timeline.length);
  });
}

test('Timeline_OnTwelveSpeakers_ShouldShowEveryLaneUnclipped', async ({ mount, page }) => {
  const stored = read('many-speakers');
  const rows = Array.from({ length: 12 }, (_, i) => ({
    ...stored.speakers.rows[i % stored.speakers.rows.length],
    id: `lane-${i}`,
    number: i + 1,
    label: `Speaker ${i + 1}`,
  }));
  const timeline = rows.map((r, i) => ({
    speakerId: r.id,
    startMs: i * 1000,
    endMs: i * 1000 + 800,
    startLabel: `00:00:${String(i).padStart(2, '0')}`,
  }));
  const view = { ...stored, speakers: { ...stored.speakers, rows, timeline } };
  await page.route(`**/api/recordings/${goldenRecordingId}`, (r) =>
    r.request().method() === 'GET' ? r.fulfill({ json: view }) : r.fallback(),
  );
  const component = await mount(<SpeakersStory />, route);
  const box = component.getByTestId(testIds.speakerTimeline);
  const lanes = box.getByRole('listitem');

  await expect(lanes).toHaveCount(12);
  for (const lane of await lanes.all()) await expect(lane).toBeVisible();
  const size = await box.evaluate((el) => ({
    clientHeight: el.clientHeight,
    scrollHeight: el.scrollHeight,
  }));
  expect(size.scrollHeight).toBeLessThanOrEqual(size.clientHeight);
  const last = await lanes.nth(11).boundingBox();
  const frame = await box.boundingBox();
  expect(last!.y + last!.height).toBeLessThanOrEqual(frame!.y + frame!.height);
});

test('Timeline_Playhead_ShouldSitAtCurrentMsOnTheTrack', async ({ mount, page }) => {
  const golden = read('speakers');
  const component = await mount(<SpeakersStory golden="speakers" />, route);
  const playhead = component.getByTestId('timeline-playhead');
  const trackPx = () => playhead.evaluate((el) => el.parentElement!.clientWidth);
  const leftPx = () => playhead.evaluate((el) => parseFloat(getComputedStyle(el).left));
  const expectedAt = async (ms: number) =>
    Math.min(await trackPx(), Math.max(0, (ms / golden.durationMs) * (await trackPx())));
  expect(await leftPx()).toBeCloseTo(0, 0);
  const playAt = (ms: number) =>
    page.locator('audio').evaluate((a: HTMLAudioElement, t) => {
      a.currentTime = t / 1000;
      a.dispatchEvent(new Event('timeupdate'));
    }, ms);
  for (const ms of [golden.durationMs / 2, golden.durationMs]) {
    const before = await leftPx();
    await playAt(ms);
    await expect
      .poll(async () => Math.abs((await leftPx()) - (await expectedAt(ms))))
      .toBeLessThan(1);
    expect(await leftPx()).not.toBeCloseTo(before, 0);
  }
  await playAt(0);
  await expect.poll(leftPx).toBeCloseTo(0, 0);
});
