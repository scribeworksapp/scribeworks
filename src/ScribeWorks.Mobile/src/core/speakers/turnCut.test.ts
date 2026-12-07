import { describe, expect, it } from 'vitest';
import { speakerOf } from './turnCut';

const turns = [
  { startMs: 0, endMs: 1000, speaker: 1 },
  { startMs: 1000, endMs: 3000, speaker: 2 },
  { startMs: 6000, endMs: 7000, speaker: 3 },
];

describe('speakerOf', () => {
  it('gives the speaker with the most overlap', () => {
    expect(speakerOf(500, 2500, turns)).toBe(2);
  });

  it('gives a tie to the earlier turn', () => {
    expect(speakerOf(500, 1500, turns)).toBe(1);
  });

  it('adds up the overlap of one speaker across turns', () => {
    const split = [
      { startMs: 0, endMs: 400, speaker: 1 },
      { startMs: 400, endMs: 700, speaker: 2 },
      { startMs: 700, endMs: 1000, speaker: 1 },
    ];
    expect(speakerOf(0, 1000, split)).toBe(1);
  });

  it('gives the nearest turn when nothing overlaps', () => {
    expect(speakerOf(4000, 4500, turns)).toBe(2);
    expect(speakerOf(5000, 5500, turns)).toBe(3);
    expect(speakerOf(9000, 9500, turns)).toBe(3);
  });

  it('is null without turns', () => {
    expect(speakerOf(0, 1000, [])).toBeNull();
  });
});
