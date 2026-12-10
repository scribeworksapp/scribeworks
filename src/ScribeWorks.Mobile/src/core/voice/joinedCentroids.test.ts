import { describe, expect, it } from 'vitest';
import { golden } from '../../upload/goldenShape';
import type { WindowResult } from '../speakers/Diarizer';
import { joinWindows, type JoinWindowsOptions } from '../speakers/speakerJoin';
import { joinedCentroids } from './joinedCentroids';

function window(index: number, speakers: WindowResult['speakers']): WindowResult {
  return { index, startMs: 0, endMs: 1000, turns: [], speakers };
}

describe('joinedCentroids', () => {
  it('speech-weights and normalises joined window speakers', () => {
    const windows = [
      window(0, [{ local: 0, centroid: [1, 0], speechMs: 3000 }]),
      window(1, [{ local: 0, centroid: [0, 1], speechMs: 1000 }]),
    ];
    const speakerOf = new Map([
      ['0:0', 1],
      ['1:0', 1],
    ]);

    const result = joinedCentroids(windows, speakerOf).get(1) as Float32Array;

    // (3, 1) / sqrt(10)
    expect(result[0]).toBeCloseTo(3 / Math.sqrt(10), 5);
    expect(result[1]).toBeCloseTo(1 / Math.sqrt(10), 5);
    expect(Math.hypot(...result)).toBeCloseTo(1, 5);
  });

  it('a null centroid adds nothing', () => {
    const windows = [
      window(0, [
        { local: 0, centroid: [0, 1], speechMs: 1000 },
        { local: 1, centroid: null, speechMs: 9000 },
        { local: 2, centroid: [1, 0], speechMs: 9000 },
      ]),
    ];
    const speakerOf = new Map([
      ['0:0', 1],
      ['0:1', 1],
    ]);

    const result = joinedCentroids(windows, speakerOf);

    expect([...result.keys()]).toEqual([1]);
    expect([...(result.get(1) as Float32Array)]).toEqual([0, 1]);
  });

  it('matches the join-golden.json case with its speakerOf', () => {
    const { cases } = golden('speakers/join-golden.json') as {
      cases: { options: JoinWindowsOptions; windows: WindowResult[] }[];
    };
    const c = cases.find((x) => x.windows.some((w) => w.speakers.some((s) => s.centroid)));
    expect(c).toBeDefined();
    const { windows, options } = c as NonNullable<typeof c>;
    const joined = joinWindows(windows, options);

    const result = joinedCentroids(windows, joined.speakerOf);

    expect([...result.keys()].sort()).toEqual([...new Set(joined.speakerOf.values())].sort());
    for (const vector of result.values()) expect(Math.hypot(...vector)).toBeCloseTo(1, 4);
  });
});
