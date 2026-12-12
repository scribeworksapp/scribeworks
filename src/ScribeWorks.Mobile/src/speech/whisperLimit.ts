import { TARGET_RATE } from './phraseSegmenter';

// Whisper's engine stops after this many tokens per second of audio, whatever is said. Thai needs two to three times
// that, so a Thai phrase is cut off part-way. Measured on the engine as the app runs it: clips ended exactly at this
// count.
export const TOKENS_PER_SECOND = 6;

// A decode this close to the cap (or on it) was cut off.
export const LIMIT_MARGIN = 2;

// The padded retry is three times the phrase, and never longer than Whisper's own window.
export const PAD_FACTOR = 3;
export const MAX_PADDED_SECONDS = 28;

export const maxTokens = (samples: number): number =>
  Math.floor((samples / TARGET_RATE) * TOKENS_PER_SECOND);

export const hitLimit = (tokens: number, samples: number): boolean =>
  tokens > 0 && tokens >= maxTokens(samples) - LIMIT_MARGIN;

// The length in samples of the padded retry, or null when padding can't raise the cap (the phrase is already as long
// as the window, or has no samples).
export function paddedLength(samples: number): number | null {
  const longest = MAX_PADDED_SECONDS * TARGET_RATE;
  if (samples <= 0 || samples >= longest) return null;
  return Math.min(samples * PAD_FACTOR, longest);
}

// The phrase followed by silence, `length` samples long.
export function padWithSilence(samples: Float32Array, length: number): Float32Array {
  const padded = new Float32Array(length);
  padded.set(samples);
  return padded;
}
