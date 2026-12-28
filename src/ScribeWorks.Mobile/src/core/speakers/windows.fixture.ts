import type { WindowResult } from './Diarizer';

const voice = (axis: number, wobble: number): number[] => {
  const v = [0, 0, 0, 0].map((_, i) => (i === axis ? 1 : 0.02 * (i + 1) * wobble));
  const n = Math.hypot(...v);
  return v.map((x) => Math.round((x / n) * 1e4) / 1e4);
};

const MIN = 60_000;
const turn = (from: number, to: number, local: number) => ({
  startMs: from * MIN,
  endMs: to * MIN,
  local,
});

/**
 * A 25 min recording of 4 people in 3 windows (10, 10 and 5 min). Local ids change from window to window; each person has
 * 3 minutes or more of speech, so at the tuning constants they join to 4 speakers. Person 1 speaks first, then 2, 3, 4.
 */
export const windowsFourSpeakers: WindowResult[] = [
  {
    index: 0,
    startMs: 0,
    endMs: 10 * MIN,
    turns: [turn(0, 3, 0), turn(3, 5, 1), turn(5, 8, 2), turn(8, 10, 3)],
    speakers: [
      { local: 0, centroid: voice(0, 1), speechMs: 3 * MIN },
      { local: 1, centroid: voice(1, 1), speechMs: 2 * MIN },
      { local: 2, centroid: voice(2, 1), speechMs: 3 * MIN },
      { local: 3, centroid: voice(3, 1), speechMs: 2 * MIN },
    ],
  },
  {
    index: 1,
    startMs: 10 * MIN,
    endMs: 20 * MIN,
    turns: [turn(10, 13, 2), turn(13, 16, 0), turn(16, 18, 3), turn(18, 20, 1)],
    speakers: [
      { local: 0, centroid: voice(3, 2), speechMs: 3 * MIN },
      { local: 1, centroid: voice(0, 2), speechMs: 2 * MIN },
      { local: 2, centroid: voice(1, 2), speechMs: 3 * MIN },
      { local: 3, centroid: voice(2, 2), speechMs: 2 * MIN },
    ],
  },
  {
    index: 2,
    startMs: 20 * MIN,
    endMs: 25 * MIN,
    turns: [turn(20, 22, 1), turn(22, 25, 0)],
    speakers: [
      { local: 0, centroid: voice(2, 3), speechMs: 3 * MIN },
      { local: 1, centroid: voice(0, 3), speechMs: 2 * MIN },
    ],
  },
];

/**
 * One window of two voices 0.65 alike that both spoke long, the second from changeMs on: the join with the similar-voices
 * rule keeps two speakers, the join without it finds one.
 */
export const windowSimilarVoices = (changeMs: number, endMs: number): WindowResult => ({
  index: 0,
  startMs: 0,
  endMs,
  turns: [
    { startMs: 0, endMs: changeMs, local: 0 },
    { startMs: changeMs, endMs, local: 1 },
  ],
  speakers: [
    { local: 0, centroid: [1, 0], speechMs: 150_000 },
    { local: 1, centroid: [0.65, Math.sqrt(1 - 0.65 ** 2)], speechMs: 150_000 },
  ],
});
