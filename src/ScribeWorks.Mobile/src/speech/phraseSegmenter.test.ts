import { describe, expect, it } from 'vitest';
import {
  createPhraseSegmenter,
  FRAME_SAMPLES,
  MAX_PHRASE_SAMPLES,
  SPLIT_WINDOW_FRAMES,
} from './phraseSegmenter';
import { concat, hiss, overlay, speech, voice } from './test-support/synthetic';
import type { Phrase } from './types';

function run(...parts: Float32Array[]) {
  const phrases: Phrase[] = [];
  const segmenter = createPhraseSegmenter(1000, (p) => phrases.push(p));
  // Feed in odd chunk sizes, as a decoder would.
  const all = concat(...parts);
  for (let at = 0; at < all.length; at += 1000) segmenter.push(all.subarray(at, at + 1000));
  return { phrases, segmenter };
}

describe('phrases', () => {
  it('cut at quietest point under cap', () => {
    // 14 s of speech, a 250 ms pause (too short to end a phrase) inside the last 2 s before the 15 s cap, then more
    // speech: the cut lands in the pause, not mid-word.
    const { phrases } = run(
      hiss(500, 0.002),
      speech(14000),
      hiss(250, 0.002, 4),
      speech(3000),
      hiss(1000, 0.002, 3),
    );
    expect(phrases.length).toBe(2);
    const cutMs = phrases[0]!.endedAtMs - 1000;
    expect(cutMs).toBeGreaterThanOrEqual(500 + 14000);
    expect(cutMs).toBeLessThanOrEqual(500 + 14000 + 250);
    expect(phrases[0]!.samples.length).toBeLessThanOrEqual(MAX_PHRASE_SAMPLES);
    expect(phrases[1]!.startedAtMs).toBe(phrases[0]!.endedAtMs);
  });

  it('never exceeds the cap and loses nothing on a long unbroken stretch', () => {
    const lead = hiss(500, 0.002);
    const input = concat(lead, speech(50000), hiss(1000, 0.002, 3));
    const { phrases } = run(lead, speech(50000), hiss(1000, 0.002, 3));
    expect(phrases.length).toBeGreaterThanOrEqual(4);
    expect(phrases.map((p) => p.id)).toEqual(phrases.map((_, i) => i + 1));
    for (const phrase of phrases.slice(0, -1)) {
      expect(phrase.samples.length).toBeLessThanOrEqual(MAX_PHRASE_SAMPLES);
      expect(phrase.samples.length).toBeGreaterThanOrEqual(
        MAX_PHRASE_SAMPLES - SPLIT_WINDOW_FRAMES * FRAME_SAMPLES,
      );
    }
    let at = Math.round(((phrases[0]!.startedAtMs - 1000) * 16000) / 1000);
    phrases.forEach((phrase, i) => {
      if (i > 0) expect(phrase.startedAtMs).toBe(phrases[i - 1]!.endedAtMs);
      expect(Array.from(phrase.samples)).toEqual(
        Array.from(input.subarray(at, at + phrase.samples.length)),
      );
      at += phrase.samples.length;
    });
  });

  it('emits nothing for silence', () => {
    expect(run(hiss(5000, 0.002)).phrases).toEqual([]);
  });

  it('ends a phrase after a pause and keeps a short pause inside one', () => {
    const { phrases } = run(
      hiss(500, 0.002),
      speech(800),
      hiss(200, 0.002),
      speech(800),
      hiss(900, 0.002),
      speech(800),
      hiss(900, 0.002),
    );
    expect(phrases.map((p) => p.id)).toEqual([1, 2]);
  });

  it('does not take steady voice for noise, nor steady noise for speech', () => {
    const steady = run(hiss(1000, 0.002), voice(3400, 0.2), hiss(1500, 0.002, 2));
    expect(steady.phrases.length).toBe(1);
    expect(steady.phrases[0]!.samples.length).toBeGreaterThan(3.4 * 16000);
    const noise = run(hiss(1000, 0.002), hiss(12000, 0.1, 7));
    expect(noise.phrases.length).toBe(1);
    expect(noise.phrases[0]!.samples.length).toBeLessThan(5 * 16000);
  });

  it('needs louder speech once the floor has risen, and ends an open phrase on flush', () => {
    const bed = hiss(32000, 0.015, 5);
    const quiet = new Float32Array(bed.length);
    quiet.set(speech(1000, 0.03), 30000 * 16);
    expect(run(overlay(bed, quiet)).phrases).toEqual([]);
    const { phrases, segmenter } = run(hiss(500, 0.002), speech(1000));
    expect(phrases).toEqual([]);
    segmenter.flush();
    expect(phrases.length).toBe(1);
  });
});
