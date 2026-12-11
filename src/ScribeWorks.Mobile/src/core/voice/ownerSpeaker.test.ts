import { describe, expect, it } from 'vitest';
import { ownerSpeaker } from './ownerSpeaker';

const rules = { matchAt: 0.5, marginAt: 0.1 };
const print = Float32Array.of(1, 0);

// A unit vector whose cosine with (1, 0) is `cosine`.
function at(cosine: number): Float32Array {
  return Float32Array.of(cosine, Math.sqrt(1 - cosine * cosine));
}

describe('ownerSpeaker', () => {
  it('picks the best at 0.6 when the next is 0.45', () => {
    const found = ownerSpeaker(
      new Map([
        [1, at(0.45)],
        [2, at(0.6)],
      ]),
      print,
      rules,
    );

    expect(found?.number).toBe(2);
    expect(found?.score).toBeCloseTo(0.6, 5);
  });

  it('is null when the margin is short (0.6 vs 0.55)', () => {
    const found = ownerSpeaker(
      new Map([
        [1, at(0.6)],
        [2, at(0.55)],
      ]),
      print,
      rules,
    );

    expect(found).toBeNull();
  });

  it('is null when the best is below matchAt (0.45)', () => {
    const found = ownerSpeaker(new Map([[1, at(0.45)]]), print, rules);

    expect(found).toBeNull();
  });

  it('takes a lone speaker at 0.55', () => {
    const found = ownerSpeaker(new Map([[3, at(0.55)]]), print, rules);

    expect(found?.number).toBe(3);
  });

  it('is null on a tie', () => {
    const found = ownerSpeaker(
      new Map([
        [1, at(0.7)],
        [2, at(0.7)],
      ]),
      print,
      rules,
    );

    expect(found).toBeNull();
  });

  it('is null for an empty map', () => {
    expect(ownerSpeaker(new Map(), print, rules)).toBeNull();
  });
});
