import type { WindowResult } from '../speakers/Diarizer';

// Per joined speaker, the speech-weighted mean of its window speakers' centroids, L2-normalised. A window speaker with
// no centroid, or one missing from speakerOf (keyed "window:local"), adds nothing.
export function joinedCentroids(
  windows: WindowResult[],
  speakerOf: Map<string, number>,
): Map<number, Float32Array> {
  const sums = new Map<number, Float64Array>();
  for (const w of windows)
    for (const s of w.speakers) {
      const joined = speakerOf.get(`${w.index}:${s.local}`);
      if (joined === undefined || !s.centroid) continue;
      const sum = sums.get(joined) ?? new Float64Array(s.centroid.length);
      for (let i = 0; i < sum.length; i += 1)
        sum[i] = (sum[i] ?? 0) + (s.centroid[i] ?? 0) * s.speechMs;
      sums.set(joined, sum);
    }
  const result = new Map<number, Float32Array>();
  for (const [joined, sum] of sums) {
    let norm = 0;
    for (const v of sum) norm += v * v;
    norm = Math.sqrt(norm);
    if (norm === 0) continue;
    result.set(
      joined,
      Float32Array.from(sum, (v) => v / norm),
    );
  }
  return result;
}
