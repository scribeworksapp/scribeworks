const FRAME = 320; // 20 ms at 16 kHz
const PERCENTILE = 0.95;
// SCR-1513 D14: raise each piece until the 95th percentile of its own frame RMS reaches this level.
const PHRASE_LEVEL = 0.06;
// SCR-1513 D15: the gain has no limit. Only the no-clipping rule below bounds it.

function frameLevels(samples: Float32Array): number[] {
  const levels: number[] = [];
  for (let start = 0; start + FRAME <= samples.length; start += FRAME) {
    let total = 0;
    for (let i = start; i < start + FRAME; i += 1) total += samples[i] * samples[i];
    levels.push(Math.sqrt(total / FRAME));
  }
  return levels;
}

// Linear interpolation between the two nearest ranks, the same as numpy's default percentile.
function percentile(values: number[], fraction: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const position = fraction * (sorted.length - 1);
  const low = Math.floor(position);
  const high = Math.ceil(position);
  return sorted[low] + (sorted[high] - sorted[low]) * (position - low);
}

// The samples to decode for a piece of speech: the piece as it is, or louder when it is quiet. Never lowers a piece and
// never lets a sample pass +-1. Returns a new array when it raises; the input is never changed.
export function phraseGain(samples: Float32Array): Float32Array {
  if (samples.length < FRAME) return samples;
  const loud = percentile(frameLevels(samples), PERCENTILE);
  if (!(loud > 0)) return samples;
  let peak = 0;
  for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
  const wanted = Math.round((PHRASE_LEVEL / loud) * 10000) / 10000;
  const gain = Math.min(wanted, 1 / peak);
  if (!(gain > 1)) return samples;
  const raised = new Float32Array(samples.length);
  const factor = Math.fround(gain);
  for (let i = 0; i < samples.length; i += 1) raised[i] = samples[i] * factor;
  return raised;
}
