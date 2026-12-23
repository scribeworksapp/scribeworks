import { describe, expect, it } from 'vitest';
import { phraseCapMs } from './phraseCap';
import { createPhraseSegmenter } from './phraseSegmenter';
import { concat, hiss, speech } from './test-support/synthetic';
import type { Phrase } from './types';

function run(parts: Float32Array[], capMs?: number) {
  const phrases: Phrase[] = [];
  const segmenter = createPhraseSegmenter(0, (p) => phrases.push(p), capMs);
  const all = concat(...parts);
  for (let at = 0; at < all.length; at += 1000) segmenter.push(all.subarray(at, at + 1000));
  segmenter.flush();
  return phrases;
}

const longest = (phrases: Phrase[]) => Math.max(...phrases.map((p) => p.samples.length));

describe('phrase cap', () => {
  it('PhraseSegmenter_WhenCapGiven_CutsThere', () => {
    const parts = [hiss(500, 0.002), speech(40_000), hiss(1000, 0.002, 3)];
    // A capped phrase ends in the last 2 s before the cap.
    expect(longest(run(parts, 28_000))).toBeLessThanOrEqual(28_000 * 16);
    expect(longest(run(parts, 28_000))).toBeGreaterThanOrEqual(26_000 * 16);
    expect(longest(run(parts))).toBeLessThanOrEqual(15_000 * 16);
  });

  it('PhraseSegmenter_WhenCapGiven_JoinsPhrasesUpToThere', () => {
    // Two 10 s phrases 600 ms apart: 20.6 s together.
    const parts = [
      hiss(500, 0.002),
      speech(10_000),
      hiss(600, 0.002, 4),
      speech(10_000),
      hiss(1500, 0.002, 3),
    ];
    const wide = run(parts, 28_000);
    expect(wide).toHaveLength(1);
    expect(wide[0]!.samples.length).toBeGreaterThan(20_000 * 16);
    expect(wide[0]!.samples.length).toBeLessThanOrEqual(28_000 * 16);
    expect(run(parts)).toHaveLength(2);
  });

  it('PhraseCap_IsFifteenSecondsForTheModelsOtherThanThai', () => {
    for (const id of ['whisper-small', 'sense-voice-small', 'parakeet-tdt-0.6b-int8'])
      expect(phraseCapMs(id)).toBe(15_000);
  });
});
