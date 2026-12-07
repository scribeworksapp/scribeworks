import { describe, expect, it } from 'vitest';
import { cutAtTurns, speakerOf } from './turnCut';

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

describe('cutAtTurns', () => {
  const ab = [
    { startMs: 0, endMs: 3000, speaker: 1 },
    { startMs: 5000, endMs: 9000, speaker: 2 },
  ];

  it('cuts a phrase over a turn change into two pieces at the gap midpoint', () => {
    expect(cutAtTurns({ startMs: 1000, endMs: 8000 }, ab)).toEqual([
      { startMs: 1000, endMs: 4000 },
      { startMs: 4000, endMs: 8000 },
    ]);
  });

  it('joins a 600 ms piece to the longer neighbour', () => {
    const turns = [
      { startMs: 0, endMs: 3000, speaker: 1 },
      { startMs: 3000, endMs: 3600, speaker: 2 },
      { startMs: 3600, endMs: 5000, speaker: 3 },
    ];
    expect(cutAtTurns({ startMs: 0, endMs: 5000 }, turns)).toEqual([
      { startMs: 0, endMs: 3600 },
      { startMs: 3600, endMs: 5000 },
    ]);
  });

  it('joins a short piece and both neighbours when they are one speaker', () => {
    const turns = [
      { startMs: 0, endMs: 3000, speaker: 1 },
      { startMs: 3000, endMs: 3600, speaker: 2 },
      { startMs: 3600, endMs: 7000, speaker: 1 },
    ];
    expect(cutAtTurns({ startMs: 0, endMs: 7000 }, turns)).toEqual([{ startMs: 0, endMs: 7000 }]);
  });

  it('gives one piece for one speaker, no turns, or a phrase outside every turn', () => {
    const one = [
      { startMs: 0, endMs: 2000, speaker: 1 },
      { startMs: 2000, endMs: 4000, speaker: 1 },
    ];
    expect(cutAtTurns({ startMs: 500, endMs: 3500 }, one)).toEqual([{ startMs: 500, endMs: 3500 }]);
    expect(cutAtTurns({ startMs: 500, endMs: 3500 }, [])).toEqual([{ startMs: 500, endMs: 3500 }]);
    expect(cutAtTurns({ startMs: 20000, endMs: 22000 }, ab)).toEqual([
      { startMs: 20000, endMs: 22000 },
    ]);
  });

  it('keeps a phrase shorter than the minimum as one piece', () => {
    expect(cutAtTurns({ startMs: 2800, endMs: 3400 }, ab)).toEqual([
      { startMs: 2800, endMs: 3400 },
    ]);
  });
});
