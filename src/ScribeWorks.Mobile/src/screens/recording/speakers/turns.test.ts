import { describe, expect, it } from 'vitest';
import type { SpeakerSegment } from '../../../core/speakers/SpeakersApi';
import { buildTurns, nextTurnOf } from './turns';

const seg = (index: number, speakerId: string | null): SpeakerSegment => ({
  index,
  startMs: index * 1000,
  endMs: index * 1000 + 1000,
  timeLabel: '00:00:00',
  text: `Line ${index}`,
  speakerId,
});

describe('buildTurns', () => {
  it('groups consecutive segments of one speaker into a turn', () => {
    const turns = buildTurns([seg(0, 'a'), seg(1, 'a'), seg(2, 'b'), seg(3, 'a')]);
    expect(turns.map((t) => [t.speakerId, t.lines.length, t.showHeader])).toEqual([
      ['a', 2, true],
      ['b', 1, true],
      ['a', 1, true],
    ]);
  });

  it('gives one turn with no header for one speaker or none', () => {
    for (const id of ['a', null]) {
      const turns = buildTurns([seg(0, id), seg(1, id)]);
      expect(turns).toHaveLength(1);
      expect(turns[0].showHeader).toBe(false);
    }
  });
});

describe('nextTurnOf', () => {
  const turns = buildTurns([seg(0, 'a'), seg(1, 'b'), seg(2, 'a'), seg(3, 'b')]);

  it('finds the speaker next turn after the playhead', () => {
    expect(nextTurnOf(turns, 'a', 500)).toBe(2);
    expect(nextTurnOf(turns, 'b', 0)).toBe(1);
  });

  it('wraps to the first turn', () => {
    expect(nextTurnOf(turns, 'a', 2500)).toBe(0);
  });

  it('gives -1 for a speaker with no turns', () => {
    expect(nextTurnOf(turns, 'z', 0)).toBe(-1);
  });
});
