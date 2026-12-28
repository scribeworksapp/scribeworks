import { describe, expect, it } from 'vitest';
import type { WindowResult } from './Diarizer';
import {
  cutClusters,
  foldTinyClusters,
  joinSpeakers,
  joinWindows,
  labelSpeakers,
  numberSpeakers,
  type LocalSpeaker,
} from './speakerJoin';
import {
  FOLD_MIN_SECONDS,
  FOLD_MIN_SHARE,
  APART_SECONDS,
  APART_THRESHOLD,
  JOIN_THRESHOLD,
} from './speakerTuning';
import { windowsFourSpeakers } from './windows.fixture';

const unit = (v: number[]) => {
  const n = Math.hypot(...v);
  return v.map((x) => x / n);
};
const speaker = (window: number, id: number, v: number[], speechSeconds = 60): LocalSpeaker => ({
  window,
  speaker: id,
  centroid: unit(v),
  speechSeconds,
});
const sorted = (clusters: number[][]) =>
  clusters.map((c) => [...c].sort((a, b) => a - b)).sort((a, b) => (a[0] ?? 0) - (b[0] ?? 0));

// Two speakers seen in three windows: A near [1, 0, 0], B near [0, 1, 0].
const twoGroups = [
  speaker(0, 0, [1, 0.1, 0]),
  speaker(0, 1, [0.1, 1, 0]),
  speaker(1, 0, [0.1, 1, 0.1]),
  speaker(1, 1, [1, 0, 0.1]),
  speaker(2, 0, [0.95, 0.05, 0.05]),
  speaker(2, 1, [0, 0.9, 0.1]),
];

describe('joinSpeakers', () => {
  it('joins two clear groups into two clusters', () => {
    expect(sorted(joinSpeakers(twoGroups))).toEqual([
      [0, 3, 4],
      [1, 2, 5],
    ]);
  });

  it('stops merging when the closest clusters are below the threshold', () => {
    // A and B have cosine similarity 0.6: joined at 0.5, kept apart at 0.7.
    const pair = [speaker(0, 0, [1, 0]), speaker(1, 0, [0.6, 0.8])];
    expect(joinSpeakers(pair, { threshold: 0.5 })).toHaveLength(1);
    expect(joinSpeakers(pair, { threshold: 0.7 })).toHaveLength(2);
  });

  it('merges down to numClusters whatever the threshold', () => {
    expect(joinSpeakers(twoGroups, { numClusters: 1 })).toHaveLength(1);
    expect(joinSpeakers(twoGroups, { numClusters: 3, threshold: 0.99 })).toHaveLength(3);
    expect(sorted(joinSpeakers(twoGroups, { numClusters: 2, threshold: 0.99 }))).toEqual([
      [0, 3, 4],
      [1, 2, 5],
    ]);
  });
});

describe('foldTinyClusters', () => {
  it('folds a cluster under 10 s into the nearest kept cluster', () => {
    const speakers = [
      ...twoGroups,
      // A third voice with 5 s of speech, nearest to B.
      speaker(2, 2, [0, 0.3, 1], 5),
    ];
    const joined = joinSpeakers(speakers);
    expect(joined).toHaveLength(3);
    const folded = foldTinyClusters(joined, speakers);
    expect(sorted(folded)).toEqual([
      [0, 3, 4],
      [1, 2, 5, 6],
    ]);
  });

  it('folds a cluster under 2 % of the speech even when it has more than 10 s', () => {
    const speakers = [
      speaker(0, 0, [1, 0, 0], 1000),
      speaker(0, 1, [0, 1, 0], 1000),
      speaker(1, 0, [0.7, 0, 0.7], 30),
    ];
    const folded = foldTinyClusters(joinSpeakers(speakers, { threshold: 0.9 }), speakers);
    expect(sorted(folded)).toEqual([[0, 2], [1]]);
  });

  it('labels speakers by speech, most first', () => {
    const speakers = [speaker(0, 0, [1, 0], 10), speaker(0, 1, [0, 1], 100)];
    expect(labelSpeakers(joinSpeakers(speakers), speakers)).toEqual([1, 0]);
  });
});

describe('cutClusters', () => {
  it('cuts clusters to N by average linkage on their centroids', () => {
    const speakers = [
      speaker(0, 0, [1, 0, 0]),
      speaker(0, 1, [0.8, 0.6, 0]),
      speaker(0, 2, [0, 0, 1]),
    ];
    expect(sorted(cutClusters([[0], [1], [2]], speakers, 2))).toEqual([[0, 1], [2]]);
  });

  it('keeps fewer clusters than N as they are', () => {
    const speakers = [speaker(0, 0, [1, 0]), speaker(0, 1, [0, 1])];
    expect(cutClusters([[0], [1]], speakers, 4)).toEqual([[0], [1]]);
  });
});

describe('joinWindows numClusters (D39)', () => {
  const MIN = 60_000;
  const tuning = {
    threshold: JOIN_THRESHOLD,
    apartSeconds: APART_SECONDS,
    apartThreshold: APART_THRESHOLD,
    minShare: FOLD_MIN_SHARE,
    minSeconds: FOLD_MIN_SECONDS,
  };
  const unitV = (v: number[]) => {
    const n = Math.hypot(...v);
    return v.map((x) => x / n);
  };
  // Four real voices, each close to its neighbour on the ring (cosine ~0.27), and a 5 s fragment nearest the first.
  const real = [
    unitV([1, 0.3, 0, 0, 0]),
    unitV([0, 1, 0.3, 0, 0]),
    unitV([0, 0, 1, 0.3, 0]),
    unitV([0.3, 0, 0, 1, 0]),
  ];
  const fragment = unitV([0.2, 0, 0, 0, 1]);
  const window = (voices: number[][], speechMs: number[]): WindowResult => {
    let at = 0;
    const turns = voices.map((_, local) => {
      const startMs = at;
      at += speechMs[local] ?? 0;
      return { startMs, endMs: at, local };
    });
    return {
      index: 0,
      startMs: 0,
      endMs: at,
      turns,
      speakers: voices.map((centroid, local) => ({
        local,
        centroid,
        speechMs: speechMs[local] ?? 0,
      })),
    };
  };

  it('folds the fragment first, so numClusters 4 keeps the four real speakers', () => {
    const w = window([...real, fragment], [2 * MIN, 2 * MIN, 2 * MIN, 2 * MIN, 5000]);
    const joined = joinWindows([w], { ...tuning, numClusters: 4 });
    expect(joined.count).toBe(4);
    expect(joined.turns.map((t) => t.speaker)).toEqual([1, 2, 3, 4, 1]);
  });

  it('cuts what is left after the fold down to N', () => {
    const w = window([...real, fragment], [2 * MIN, 2 * MIN, 2 * MIN, 2 * MIN, 5000]);
    const joined = joinWindows([w], { ...tuning, numClusters: 2 });
    expect(joined.count).toBe(2);
    // The ring's neighbours are the closest pairs: 0 with 1 or 3.
    expect(new Set(joined.turns.map((t) => t.speaker))).toEqual(new Set([1, 2]));
  });

  it('keeps fewer than N clusters after the fold', () => {
    const w = window([real[0] ?? [], real[2] ?? [], fragment], [2 * MIN, 2 * MIN, 5000]);
    expect(joinWindows([w], { ...tuning, numClusters: 4 }).count).toBe(2);
  });

  it('leaves numClusters null to the threshold', () => {
    const w = window([...real, fragment], [2 * MIN, 2 * MIN, 2 * MIN, 2 * MIN, 5000]);
    expect(joinWindows([w], { ...tuning, numClusters: null }).count).toBe(4);
  });
});

describe('joinWindows speakers without a centroid (D40)', () => {
  const tuning = {
    threshold: JOIN_THRESHOLD,
    apartSeconds: APART_SECONDS,
    apartThreshold: APART_THRESHOLD,
    numClusters: null,
    minShare: FOLD_MIN_SHARE,
    minSeconds: FOLD_MIN_SECONDS,
  };
  const win = (
    turns: [number, number, number][],
    speakers: [number, number[] | null, number][],
  ): WindowResult => ({
    index: 0,
    startMs: 0,
    endMs: 1_000_000,
    turns: turns.map(([startMs, endMs, local]) => ({ startMs, endMs, local })),
    speakers: speakers.map(([local, centroid, speechMs]) => ({ local, centroid, speechMs })),
  });
  const A = [1, 0];
  const B = [0, 1];

  it('gives a turn the speaker of the nearest turn in time, not of the speaker it overlaps most', () => {
    // Local 2 has no centroid. It overlaps local 1 for 1 s, but its turn at 100-102 s is 2 s from local 0's end.
    const w = win(
      [
        [0, 100_000, 0],
        [101_500, 200_000, 1],
        [100_000, 102_000, 2],
      ],
      [
        [0, A, 100_000],
        [1, B, 98_500],
        [2, null, 2000],
      ],
    );
    // The turn touches local 0's end (gap 0) and overlaps local 1's start by 500 ms (gap 0): the earlier wins.
    expect(joinWindows([w], tuning).turns.map((t) => t.speaker)).toEqual([1, 1, 2]);
  });

  it('counts overlap as gap 0 and takes the smaller gap otherwise', () => {
    const w = win(
      [
        [0, 30_000, 0],
        [60_000, 90_000, 1],
        [40_000, 41_000, 2],
        [58_000, 59_000, 2],
      ],
      [
        [0, A, 30_000],
        [1, B, 30_000],
        [2, null, 2000],
      ],
    );
    expect(joinWindows([w], tuning).turns.map((t) => t.speaker)).toEqual([1, 1, 2, 2]);
  });

  it('breaks an equal gap towards the earlier turn', () => {
    const w = win(
      [
        [0, 30_000, 0],
        [40_000, 70_000, 1],
        [33_000, 37_000, 2],
      ],
      [
        [0, A, 30_000],
        [1, B, 30_000],
        [2, null, 4000],
      ],
    );
    expect(joinWindows([w], tuning).turns.map((t) => t.speaker)).toEqual([1, 1, 2]);
  });

  it('does not count its speech towards a cluster, and never takes another centroid-less turn', () => {
    // Local 1's 5 s is under the 10 s limit and folds into local 0; the null speaker's 500 s would save it if it counted.
    const w = win(
      [
        [0, 100_000, 0],
        [100_000, 105_000, 1],
        [105_000, 605_000, 2],
        [700_000, 701_000, 3],
      ],
      [
        [0, A, 100_000],
        [1, B, 5000],
        [2, null, 500_000],
        [3, null, 1000],
      ],
    );
    const joined = joinWindows([w], tuning);
    expect(joined.count).toBe(1);
    expect(joined.turns.map((t) => t.speaker)).toEqual([1, 1, 1, 1]);
  });

  it('makes one speaker of a recording where nobody has a centroid', () => {
    const w = win(
      [
        [0, 5000, 0],
        [6000, 9000, 1],
      ],
      [
        [0, null, 5000],
        [1, null, 3000],
      ],
    );
    expect(joinWindows([w], tuning)).toEqual({
      turns: [
        { startMs: 0, endMs: 5000, speaker: 1 },
        { startMs: 6000, endMs: 9000, speaker: 1 },
      ],
      count: 1,
      speakerOf: new Map(),
    });
  });
});

describe('numberSpeakers', () => {
  it('numbers clusters 1-based in the order of their first turn', () => {
    const turns = [
      { startMs: 5000, endMs: 6000, speaker: 0 },
      { startMs: 0, endMs: 1000, speaker: 2 },
      { startMs: 2000, endMs: 3000, speaker: 1 },
    ];
    expect(numberSpeakers([[0], [1], [2]], turns)).toEqual([3, 2, 1]);
  });
});

describe('windowsFourSpeakers', () => {
  it('joins to 4 speakers at the tuning constants', () => {
    const joined = joinWindows(windowsFourSpeakers, {
      threshold: JOIN_THRESHOLD,
      apartSeconds: APART_SECONDS,
      apartThreshold: APART_THRESHOLD,
      numClusters: null,
      minShare: FOLD_MIN_SHARE,
      minSeconds: FOLD_MIN_SECONDS,
    });
    expect(joined.count).toBe(4);
    expect(new Set(joined.turns.map((t) => t.speaker))).toEqual(new Set([1, 2, 3, 4]));
    expect(joined.turns.map((t) => t.speaker).slice(0, 4)).toEqual([1, 2, 3, 4]);
  });
});
