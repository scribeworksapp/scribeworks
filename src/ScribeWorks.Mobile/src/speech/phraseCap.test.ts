import { describe, expect, it } from 'vitest';
import { phraseCapMs } from './phraseCap';
import { createPhraseSegmenter } from './phraseSegmenter';
import { concat, hiss, speech } from './test-support/synthetic';
import type { Phrase } from './types';

describe('phrase cap', () => {
  it('PhraseSegmenter_WhenCapGiven_CutsThere', () => {
    const run = (capMs?: number) => {
      const phrases: Phrase[] = [];
      const segmenter = createPhraseSegmenter(0, (p) => phrases.push(p), capMs);
      const all = concat(hiss(500, 0.002), speech(40_000), hiss(1000, 0.002, 3));
      for (let at = 0; at < all.length; at += 1000) segmenter.push(all.subarray(at, at + 1000));
      segmenter.flush();
      return phrases;
    };
    const longest = (phrases: Phrase[]) => Math.max(...phrases.map((p) => p.samples.length));
    expect(longest(run(28_000))).toBeLessThanOrEqual(28_000 * 16);
    expect(longest(run(28_000))).toBeGreaterThan(15_000 * 16);
    expect(longest(run())).toBeLessThanOrEqual(15_000 * 16);
  });

  it('PhraseCap_IsFifteenSecondsForEveryModel', () => {
    for (const id of [
      'whisper-small',
      'gigaspeech2-thai',
      'sense-voice-small',
      'parakeet-tdt-0.6b-int8',
    ])
      expect(phraseCapMs(id)).toBe(15_000);
  });
});
