// The app's voice measure, copied once from speech/thinRetry.ts (frameLevels and voiceSeconds are not exported there).
// A test holds this copy to decodeWithRetry's own choice of which pieces are thin.
const FRAME = 320; // 20 ms at 16 kHz
const RATE = 16000;
const VOICE_MARGIN = 10 ** (10 / 20); // voice is 10 dB over the piece's own 10th percentile frame
const FLOOR_PERCENTILE = 0.1; // nearest rank
const FRAMES_PER_SECOND = 50;

export function frameLevels(samples: Float32Array): number[] {
  const levels: number[] = [];
  for (let at = 0; at + FRAME <= samples.length; at += FRAME) {
    let sum = 0;
    for (let i = at; i < at + FRAME; i++) sum += samples[i] * samples[i];
    levels.push(Math.sqrt(sum / FRAME));
  }
  return levels;
}

function voiceThreshold(levels: readonly number[]): number {
  const sorted = [...levels].sort((a, b) => a - b);
  const floor = sorted[Math.max(0, Math.ceil(FLOOR_PERCENTILE * sorted.length) - 1)];
  return floor * VOICE_MARGIN;
}

// Seconds of voice in the samples.
export function voiceSeconds(samples: Float32Array): number {
  const levels = frameLevels(samples);
  if (levels.length === 0) return 0;
  const least = voiceThreshold(levels);
  return levels.filter((level) => level > 0 && level >= least).length / FRAMES_PER_SECOND;
}

// Seconds of voice between two times (seconds from the start of the samples). Voice is judged against the whole
// piece's floor, as the app does, and only the frames inside the span are counted.
export function voiceBetween(samples: Float32Array, fromS: number, toS: number): number {
  const levels = frameLevels(samples);
  if (levels.length === 0) return 0;
  const least = voiceThreshold(levels);
  const first = Math.max(0, Math.floor((fromS * RATE) / FRAME));
  const last = Math.min(levels.length, Math.ceil((toS * RATE) / FRAME));
  let count = 0;
  for (let i = first; i < last; i++) if (levels[i] > 0 && levels[i] >= least) count++;
  return count / FRAMES_PER_SECOND;
}
