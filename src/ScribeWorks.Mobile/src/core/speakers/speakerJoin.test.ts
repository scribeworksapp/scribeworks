import { describe, expect, it } from 'vitest';
import {
  foldTinyClusters,
  joinSpeakers,
  joinWindows,
  labelSpeakers,
  numberSpeakers,
  type LocalSpeaker,
} from './speakerJoin';
import { FOLD_MIN_SECONDS, FOLD_MIN_SHARE, JOIN_THRESHOLD } from './speakerTuning';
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

describe('null centroids', () => {
  it('folds a speaker with no centroid into the speaker it shares the most time with', () => {
    const speakers: LocalSpeaker[] = [
      speaker(0, 0, [1, 0, 0]),
      speaker(0, 1, [0, 1, 0]),
      { window: 0, speaker: 2, centroid: null, speechSeconds: 30, shared: { 0: 1000, 1: 9000 } },
    ];
    const folded = foldTinyClusters(joinSpeakers(speakers), speakers);
    expect(sorted(folded)).toEqual([[0], [1, 2]]);
  });

  it('folds it into the largest cluster when it shares no time', () => {
    const speakers: LocalSpeaker[] = [
      speaker(0, 0, [1, 0, 0], 20),
      speaker(0, 1, [0, 1, 0], 90),
      { window: 1, speaker: 0, centroid: null, speechSeconds: 30, shared: {} },
    ];
    expect(sorted(foldTinyClusters(joinSpeakers(speakers), speakers))).toEqual([[0], [1, 2]]);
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
      numClusters: null,
      minShare: FOLD_MIN_SHARE,
      minSeconds: FOLD_MIN_SECONDS,
    });
    expect(joined.count).toBe(4);
    expect(new Set(joined.turns.map((t) => t.speaker))).toEqual(new Set([1, 2, 3, 4]));
    expect(joined.turns.map((t) => t.speaker).slice(0, 4)).toEqual([1, 2, 3, 4]);
  });
});
