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
  const lanes = timeline.getByRole('group');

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

  await expect(timeline.getByRole('group')).toHaveCount(golden.speakers.rows.length);
  const avatar = timeline
    .getByRole('group', { name: new RegExp(`^${grey.label},`) })
    .getByRole('img');
  await expect(avatar).toHaveAttribute('data-tint', '0');
  await expect(avatar).toHaveText('7');

  // It scrolls inside its own box instead of growing the page.
  const box = await timeline.evaluate((el) => ({
    clientHeight: el.clientHeight,
    scrollHeight: el.scrollHeight,
    overflowY: getComputedStyle(el).overflowY,
  }));
  expect(box.overflowY).toBe('auto');
  expect(box.scrollHeight).toBeGreaterThan(box.clientHeight);
});

for (const name of ['identifying', 'failed', 'needs-audio', 'none'] as const) {
  test(`Timeline_WhenNotDone_ShouldRenderNothing (${name})`, async ({ mount }) => {
    const component = await mount(<SpeakersStory golden={name} />, route);

    await expect(component.getByText(read(name).segments[0].text)).toBeVisible();
    await expect(component.getByTestId(testIds.speakerTimeline)).toHaveCount(0);
  });
}
