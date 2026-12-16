import { describe, expect, it } from 'vitest';
import {
  createPhraseSegmenter,
  FRAME_SAMPLES,
  MAX_PHRASE_SAMPLES,
  SPLIT_WINDOW_FRAMES,
} from './phraseSegmenter';
import { concat, hiss, speech, voice } from './test-support/synthetic';
import type { Phrase } from './types';

// The last phrase is held for a possible join, so a run ends with flush() unless the spec looks at the held state.
function run(...parts: Float32Array[]) {
  const done = start(...parts);
  done.segmenter.flush();
  return done;
}

// Speech-like, with a carrier the high-pass in the level meter does not take out.
function bright(ms: number, amplitude: number): Float32Array {
  const out = new Float32Array((ms * 16000) / 1000);
  for (let i = 0; i < out.length; i++) {
    const envelope = 0.3 + 0.7 * Math.abs(Math.sin((Math.PI * 2.5 * i) / 16000));
    out[i] = amplitude * envelope * Math.sin((2 * Math.PI * 1000 * i) / 16000);
  }
  return out;
}

function start(...parts: Float32Array[]) {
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
    // The levels are smoothed over 5 frames, so the cut may sit one frame past the pause.
    expect(cutMs).toBeLessThanOrEqual(500 + 14000 + 250 + 20);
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
      hiss(2000, 0.002),
      speech(800),
      hiss(2000, 0.002),
    );
    expect(phrases.map((p) => p.id)).toEqual([1, 2]);
  });

  it('does not take steady voice for noise, nor steady noise for speech', () => {
    const steady = run(hiss(1000, 0.002), voice(3400, 0.2), hiss(1500, 0.002, 2));
    expect(steady.phrases.length).toBe(1);
    expect(steady.phrases[0]!.samples.length).toBeGreaterThan(3.4 * 16000);
    const noise = run(hiss(1000, 0.002), hiss(12000, 0.1, 7));
    // There is no steady-noise recovery any more: the room's level catches up with the noise once it has filled the
    // last 10 s, and the phrase ends then.
    expect(noise.phrases.length).toBe(1);
    expect(noise.phrases[0]!.samples.length).toBeLessThan(10.5 * 16000);
  });

  it('ends an open phrase on flush', () => {
    const { phrases, segmenter } = start(hiss(500, 0.002), speech(1000));
    expect(phrases).toEqual([]);
    segmenter.flush();
    expect(phrases.length).toBe(1);
  });

  it('QuietSpeechInSteadyNoiseIsCut', () => {
    // 1 kHz bursts in a bed of steady hiss, loud enough for the room's level to follow the bed but only about 6 dB over
    // it: the cutter that tracked the floor with fixed minimums missed it.
    const bed = hiss(8000, 0.015, 5);
    const burst = bright(1000, 0.2);
    const input = Float32Array.from(bed);
    input.set(
      burst.map((x, i) => x + bed[4000 * 16 + i]!),
      4000 * 16,
    );
    const { phrases } = run(input);
    expect(phrases.length).toBe(1);
    const startMs = phrases[0]!.startedAtMs - 1000;
    expect(startMs).toBeLessThanOrEqual(4000);
    expect(startMs).toBeGreaterThanOrEqual(4000 - 400);
    expect(phrases[0]!.endedAtMs - 1000).toBeGreaterThanOrEqual(5000);
  });

  it('ShortPhrasesMergeUpToTheCap', () => {
    const parts = [hiss(500, 0.002)];
    for (let i = 0; i < 20; i++) parts.push(speech(1000), hiss(700, 0.002, i + 2));
    const { phrases } = run(...parts);
    expect(phrases.length).toBeGreaterThanOrEqual(2);
    expect(phrases.length).toBeLessThan(20);
    for (const phrase of phrases)
      expect(phrase.samples.length).toBeLessThanOrEqual(MAX_PHRASE_SAMPLES);
    // Seven bursts and the quiet between them fit 15 s, so the first phrase holds several.
    expect(phrases[0]!.samples.length).toBeGreaterThan(8 * 16000);
    phrases.forEach((phrase, i) => {
      if (i > 0) expect(phrase.startedAtMs).toBeGreaterThanOrEqual(phrases[i - 1]!.endedAtMs);
    });
  });

  it('MergedPhraseKeepsTheSilenceBetween', () => {
    const lead = hiss(500, 0.002);
    const input = concat(lead, speech(800), hiss(700, 0.002, 3), speech(800), hiss(2500, 0.002, 4));
    const { phrases } = run(input);
    expect(phrases.length).toBe(1);
    const phrase = phrases[0]!;
    expect(phrase.samples.length).toBe(((phrase.endedAtMs - phrase.startedAtMs) * 16000) / 1000);
    // The silence between the two bursts is in the samples, untouched.
    const from = Math.round(((phrase.startedAtMs - 1000) * 16000) / 1000);
    expect(Array.from(phrase.samples)).toEqual(
      Array.from(input.subarray(from, from + phrase.samples.length)),
    );
    expect(phrase.samples.length).toBeGreaterThan(2.3 * 16000);
  });

  it('HeldPhraseIsEmittedOnFlush', () => {
    const { phrases, segmenter } = start(hiss(500, 0.002), speech(800), hiss(600, 0.002, 3));
    expect(phrases).toEqual([]);
    segmenter.flush();
    expect(phrases.length).toBe(1);
    segmenter.flush();
    expect(phrases.length).toBe(1);
  });

  it('GapLongerThanTheMergeEndsThePhrase', () => {
    // Silence long enough to let the held phrase go, with no new phrase to join.
    const alone = start(hiss(500, 0.002), speech(800), hiss(3000, 0.002, 3));
    expect(alone.phrases.length).toBe(1);
    // A second phrase that starts after the gap does not join the first.
    const two = start(
      hiss(500, 0.002),
      speech(800),
      hiss(2500, 0.002, 3),
      speech(800),
      hiss(600, 0.002, 4),
    );
    expect(two.phrases.length).toBe(1);
    two.segmenter.flush();
    expect(two.phrases.length).toBe(2);
    expect(two.phrases[1]!.startedAtMs).toBeGreaterThan(two.phrases[0]!.endedAtMs);
  });

  it('CapStillCutsAtTheQuietestPoint', () => {
    // A short phrase is held when a long one starts that cannot join it: the long one is still cut in its pause.
    const { phrases } = run(
      hiss(500, 0.002),
      speech(1000),
      hiss(800, 0.002, 3),
      speech(13500),
      hiss(250, 0.002, 4),
      speech(3000),
      hiss(1000, 0.002, 3),
    );
    for (const phrase of phrases)
      expect(phrase.samples.length).toBeLessThanOrEqual(MAX_PHRASE_SAMPLES);
    const cut = phrases.find(
      (p) =>
        p.endedAtMs - 1000 >= 500 + 1000 + 800 + 13000 &&
        p.endedAtMs - 1000 <= 500 + 1000 + 800 + 13500 + 250 + 20,
    );
    expect(cut).toBeDefined();
  });
});
