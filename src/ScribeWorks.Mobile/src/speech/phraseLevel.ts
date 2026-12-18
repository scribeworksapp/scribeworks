import { FRAME_SAMPLES } from './phraseSegmenter';

const FLOOR_DB = -120;
const PERCENTILE = 0.95;

// How loud a piece of speech is: the 95th percentile (nearest rank) of the RMS of its 20 ms frames, in dBFS, never
// under -120. The loud end, so a short pause inside a phrase doesn't make it look quiet. Null when there is less than
// one frame.
export function phraseLevelDb(samples: Float32Array): number | null {
  const frames = Math.floor(samples.length / FRAME_SAMPLES);
  if (frames === 0) return null;
  const levels: number[] = [];
  for (let f = 0; f < frames; f++) {
    let sum = 0;
    for (let i = f * FRAME_SAMPLES; i < (f + 1) * FRAME_SAMPLES; i++)
      sum += samples[i]! * samples[i]!;
    levels.push(Math.sqrt(sum / FRAME_SAMPLES));
  }
  levels.sort((a, b) => a - b);
  const rms = levels[Math.ceil(PERCENTILE * frames) - 1]!;
  return rms > 0 ? Math.max(FLOOR_DB, 20 * Math.log10(rms)) : FLOOR_DB;
}
