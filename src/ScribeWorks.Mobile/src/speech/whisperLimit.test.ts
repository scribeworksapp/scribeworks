import { describe, expect, it } from 'vitest';
import { hitLimit, maxTokens, padWithSilence, paddedLength } from './whisperLimit';

describe('whisperLimit', () => {
  it.each([
    [4.23, 25],
    [5.09, 30],
    [9.32, 55],
    [1, 6],
  ])('maxTokens_WhenClipIs_%ds_ShouldBe_%d', (seconds, cap) => {
    expect(maxTokens(Math.round(seconds * 16000))).toBe(cap);
  });

  it('hitLimit_WhenUnderOrAtTheCap_ShouldBeTrueOnlyAtOrOver', () => {
    const samples = 4 * 16000; // cap 24
    expect([22, 23, 24, 25].map((n) => hitLimit(n, samples))).toEqual([false, false, true, true]);
  });

  it('hitLimit_WhenAOneSecondPhraseHasFourTokens_ShouldBeFalse', () => {
    expect(hitLimit(4, 16000)).toBe(false);
  });

  it('hitLimit_WhenNothingWasDecoded_ShouldBeFalse', () => {
    expect(hitLimit(0, 0)).toBe(false);
    expect(hitLimit(0, 4000)).toBe(false);
    expect(hitLimit(3, 2000)).toBe(false); // a cap of 0
  });

  it.each([
    [4, 12],
    [9, 27],
    [12, 28],
    [27.9, 28],
  ])('paddedLength_WhenPhraseIs_%ds_ShouldBe_%ds', (seconds, padded) => {
    expect(paddedLength(Math.round(seconds * 16000))).toBe(padded * 16000);
  });

  it('paddedLength_WhenPhraseIsAsLongAsTheWindowOrEmpty_ShouldBeNull', () => {
    expect(paddedLength(28 * 16000)).toBeNull();
    expect(paddedLength(30 * 16000)).toBeNull();
    expect(paddedLength(0)).toBeNull();
  });

  it('padWithSilence_ShouldKeepTheAudioAndFillTheRestWithZeros', () => {
    const padded = padWithSilence(Float32Array.of(0.5, -0.5), 5);
    expect(Array.from(padded)).toEqual([0.5, -0.5, 0, 0, 0]);
  });
});
