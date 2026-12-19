import { describe, expect, it } from 'vitest';
import type { SpeakerRow, TranscriptSegment } from '../../../api/recordingsTypes';
import { groupTurns } from './groupTurns';

const row = (id: string, number: number): SpeakerRow => ({
  id,
  number,
  name: null,
  label: `Speaker ${number}`,
  initials: String(number),
  tint: number,
  isYou: false,
  talkLabel: '',
  sharePct: 0,
  lines: 0,
  isShort: false,
  samples: [],
  match: null,
  matchTip: null,
  unmatch: null,
  unmatchLabel: null,
});
const seg = (index: number, speakerId: string | null): TranscriptSegment => ({
  index,
  startMs: index * 1000,
  endMs: index * 1000 + 900,
  timeLabel: '',
  text: `line ${index}`,
  speakerId,
  languageTag: null,
});
const a = row('a', 1);
const b = row('b', 2);

describe('groupTurns', () => {
  it('Consecutive_WhenOneSpeaker_ShouldMakeOneTurn', () => {
    const turns = groupTurns([seg(6, 'a'), seg(7, 'a'), seg(8, 'b'), seg(9, 'a')], [a, b]);
    expect(turns.map((t) => [t.speaker?.id, t.lines.length])).toEqual([
      ['a', 2],
      ['b', 1],
      ['a', 1],
    ]);
  });

  it('Segment_WhenWithoutSpeaker_ShouldJoinNoNamedTurn', () => {
    const turns = groupTurns([seg(1, 'a'), seg(2, null), seg(3, null), seg(4, 'a')], [a, b]);
    expect(turns.map((t) => [t.speaker?.id ?? null, t.lines.length])).toEqual([
      ['a', 1],
      [null, 2],
      ['a', 1],
    ]);
  });

  it('Rows_WhenNone_ShouldMakeOneTurnWithNoSpeaker', () => {
    const turns = groupTurns([seg(1, null), seg(2, null)], []);
    expect(turns).toHaveLength(1);
    expect(turns[0].speaker).toBeNull();
  });

  it('Rows_WhenExactlyOne_ShouldMakeOneTurnWithNoSpeaker', () => {
    const turns = groupTurns([seg(1, 'a'), seg(2, 'a'), seg(3, null)], [a]);
    expect(turns).toHaveLength(1);
    expect(turns[0].speaker).toBeNull();
    expect(turns[0].lines).toHaveLength(3);
  });

  it('Order_ShouldKeepSegmentOrderAndPosition', () => {
    const segments = [seg(6, 'a'), seg(7, 'b'), seg(9, 'b'), seg(10, 'a')];
    const turns = groupTurns(segments, [a, b]);
    const flat = turns.flatMap((t) => t.lines);
    expect(flat.map((l) => l.segment.index)).toEqual([6, 7, 9, 10]);
    expect(flat.map((l) => l.position)).toEqual([0, 1, 2, 3]);
  });

  it('Segments_WhenEmpty_ShouldMakeNoTurns', () => {
    expect(groupTurns([], [a, b])).toEqual([]);
  });
});
