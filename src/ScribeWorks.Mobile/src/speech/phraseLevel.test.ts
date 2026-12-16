import { describe, expect, it } from 'vitest';
import { phraseLevelDb } from './phraseLevel';

const sine = (seconds: number, amplitude: number) => {
  const out = new Float32Array(seconds * 16000);
  for (let i = 0; i < out.length; i++)
    out[i] = amplitude * Math.sin((2 * Math.PI * 1000 * i) / 16000);
  return out;
};

describe('phraseLevelDb', () => {
  it('PhraseLevelMatchesTheSineAndSilenceFixtures', () => {
    expect(phraseLevelDb(sine(1, 0.1))).toBeCloseTo(-23.0, 1);
    expect(phraseLevelDb(new Float32Array(16000))).toBe(-120);
    expect(phraseLevelDb(new Float32Array(319))).toBeNull();
  });

  it('PhraseLevel_WhenMostFramesAreQuiet_FollowsTheLoudEnd', () => {
    const samples = new Float32Array(16000);
    samples.set(sine(0.2, 0.1)); // the loudest 10 of 50 frames
    expect(phraseLevelDb(samples)).toBeCloseTo(-23.0, 1);
  });
});
