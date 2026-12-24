import { describe, expect, it } from 'vitest';
import { createPhraseSegmenter, TARGET_RATE } from './phraseSegmenter';
import { concat, hiss } from './test-support/synthetic';
import type { Phrase } from './types';

// Speech-like noise with 2.5 Hz dips, so a start in the middle of it can land on a dip.
function noisy(ms: number): Float32Array {
  const out = new Float32Array((ms * TARGET_RATE) / 1000);
  let state = 5;
  for (let i = 0; i < out.length; i++) {
    state = (state * 1664525 + 1013904223) >>> 0;
    const envelope = 0.1 + 0.9 * Math.abs(Math.sin((Math.PI * 2.5 * i) / TARGET_RATE));
    out[i] = 0.2 * envelope * ((state / 0xffffffff) * 2 - 1);
  }
  return out;
}

const dense = concat(hiss(500, 0.002), noisy(70_000), hiss(1500, 0.002, 2));
const at = (ms: number) => Math.round((ms * TARGET_RATE) / 1000);

// The first phrase a segmenter that starts at `switchMs` finds in the next 8 s, with or without listening to the 10 s
// before first.
function firstPhrase(switchMs: number, warm: boolean): Phrase | undefined {
  const phrases: Phrase[] = [];
  const segmenter = createPhraseSegmenter(switchMs, (p) => phrases.push(p), 15_000);
  if (warm) segmenter.warm(dense.subarray(at(Math.max(0, switchMs - 10_000)), at(switchMs)));
  const rest = dense.subarray(at(switchMs), at(switchMs + 8000));
  for (let from = 0; from < rest.length; from += 8000)
    segmenter.push(rest.subarray(from, from + 8000));
  segmenter.flush();
  return phrases[0];
}

describe('phraseSegmenter warm', () => {
  // 120 switch points from a fixed seed, in the middle of dense speech.
  const points: number[] = [];
  let seed = 12345;
  for (let i = 0; i < 120; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    points.push(11_000 + Math.floor((seed / 0xffffffff) * 50_000));
  }

  it('Warm_InDenseSpeech_LosesAtMost40msAtEachOf120SwitchPoints', () => {
    const losses = points.map((p) => firstPhrase(p, true)!.startedAtMs - p);
    expect(Math.max(...losses)).toBeLessThanOrEqual(40);
    expect(Math.min(...losses)).toBeGreaterThanOrEqual(0);
  });

  it('Warm_ShowsTheColdStartIsWorse', () => {
    // Without it the same points lose more, so the test above can tell the two apart.
    const losses = points.map((p) => firstPhrase(p, false)!.startedAtMs - p);
    expect(Math.max(...losses)).toBeGreaterThan(40);
  });

  it('Warm_CutsNoPhraseFromTheAudioItListensTo_AndKeepsTheClock', () => {
    const phrases: Phrase[] = [];
    const segmenter = createPhraseSegmenter(30_000, (p) => phrases.push(p), 15_000);
    segmenter.warm(dense.subarray(at(20_000), at(30_000)));
    expect(phrases).toEqual([]);
    segmenter.push(dense.subarray(at(30_000), at(36_000)));
    segmenter.flush();
    expect(phrases.length).toBeGreaterThan(0);
    for (const phrase of phrases) {
      expect(phrase.startedAtMs).toBeGreaterThanOrEqual(30_000);
      expect(phrase.endedAtMs).toBeLessThanOrEqual(36_020);
    }
  });

  it('Warm_NotCalled_GivesTheSamePhrasesAsBefore', () => {
    const run = () => {
      const phrases: Phrase[] = [];
      const segmenter = createPhraseSegmenter(0, (p) => phrases.push(p), 15_000);
      segmenter.push(dense.subarray(0, at(40_000)));
      segmenter.flush();
      return phrases.map((p) => [p.startedAtMs, p.endedAtMs]);
    };
    expect(run()).toEqual([
      [300, 14_500],
      [14_500, 28_880],
      [28_880, 40_000],
    ]);
  });
});
