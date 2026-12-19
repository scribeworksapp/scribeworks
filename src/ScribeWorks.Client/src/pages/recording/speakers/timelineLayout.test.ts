import { describe, expect, test } from 'vitest';
import type { SpeakerRow, TimelineBlock } from '../../../api/recordingsTypes';
import { layoutTimeline, playheadPx } from './timelineLayout';

const row = (id: string, number: number): SpeakerRow => ({
  id,
  number,
  name: null,
  label: `Speaker ${number}`,
  initials: String(number),
  tint: number,
  isYou: false,
  talkLabel: '0:10',
  sharePct: 50,
  lines: 1,
  isShort: false,
  samples: [],
  match: null,
  matchTip: null,
  unmatch: null,
  unmatchLabel: null,
});

const rows = [row('b', 2), row('a', 1)];

describe('layoutTimeline', () => {
  test('Layout_WhenBlocksPlaced_ShouldUseTheirShareOfTheDuration', () => {
    const timeline: TimelineBlock[] = [
      { speakerId: 'a', startMs: 25_000, endMs: 50_000, startLabel: '' },
    ];
    const [, lane] = layoutTimeline(rows, timeline, 100_000, 400);

    expect(lane.blocks[0].leftPx).toBe(100);
    expect(lane.blocks[0].widthPx).toBe(100);
  });

  test('Layout_WhenBlockUnderTwoPixels_ShouldGiveItTwoPixels', () => {
    const timeline: TimelineBlock[] = [
      { speakerId: 'a', startMs: 1_000, endMs: 1_100, startLabel: '' },
    ];
    const [, lane] = layoutTimeline(rows, timeline, 1_000_000, 400);

    expect(lane.blocks[0].widthPx).toBe(2);
  });

  test('Layout_Always_ShouldFollowTheOrderOfRows', () => {
    const lanes = layoutTimeline(rows, [], 1000, 100);

    expect(lanes.map((l) => l.row.id)).toEqual(['b', 'a']);
  });

  test('Layout_WhenNoDuration_ShouldNotDivideByZero', () => {
    const timeline: TimelineBlock[] = [{ speakerId: 'a', startMs: 0, endMs: 10, startLabel: '' }];
    const [, lane] = layoutTimeline(rows, timeline, 0, 100);

    expect(lane.blocks[0].leftPx).toBe(0);
    expect(lane.blocks[0].widthPx).toBe(2);
  });
});

describe('playheadPx', () => {
  test('Playhead_Always_ShouldBeClampedToTheTrack', () => {
    expect(playheadPx(50, 100, 200)).toBe(100);
    expect(playheadPx(500, 100, 200)).toBe(200);
    expect(playheadPx(-5, 100, 200)).toBe(0);
    expect(playheadPx(5, 0, 200)).toBe(0);
  });
});
