import { describe, expect, it } from 'vitest';
import { phraseGain } from './phraseGain';

const FRAME = 320;

function constant(value: number, length: number): Float32Array {
  return new Float32Array(length).fill(value);
}

function level95(samples: Float32Array): number {
  const levels: number[] = [];
  for (let s = 0; s + FRAME <= samples.length; s += FRAME) {
    let total = 0;
    for (let i = s; i < s + FRAME; i += 1) total += samples[i] * samples[i];
    levels.push(Math.sqrt(total / FRAME));
  }
  levels.sort((a, b) => a - b);
  const position = 0.95 * (levels.length - 1);
  const low = Math.floor(position);
  const high = Math.ceil(position);
  return levels[low] + (levels[high] - levels[low]) * (position - low);
}

describe('phraseGain', () => {
  it('QuietPieceIsRaisedToTheLevel', () => {
    const out = phraseGain(constant(0.01, 3200));
    expect(level95(out)).toBeCloseTo(0.06, 3);
  });

  it('LoudPieceIsNeverLowered', () => {
    const loud = constant(0.2, 3200);
    expect(Array.from(phraseGain(loud))).toEqual(Array.from(loud));
  });

  it('GainHasNoLimit', () => {
    const out = phraseGain(constant(0.0005, 3200));
    expect(level95(out)).toBeCloseTo(0.06, 3);
    expect(out[0] / 0.0005).toBeGreaterThan(100);
  });

  it('GainNeverClips', () => {
    const quiet = constant(0.01, 3200);
    quiet[100] = 0.5;
    const out = phraseGain(quiet);
    const peak = Math.max(...Array.from(out, Math.abs));
    expect(peak).toBeLessThanOrEqual(1);
    expect(peak).toBeCloseTo(1, 5);
    expect(out[0]).toBeCloseTo(0.02, 5);
  });

  it('SilenceAndShortPiecesAreUnchanged', () => {
    const silence = new Float32Array(3200);
    expect(phraseGain(silence)).toBe(silence);
    const short = constant(0.01, 319);
    expect(phraseGain(short)).toBe(short);
  });

  it('InputIsNeverChanged', () => {
    const input = constant(0.01, 3200);
    const copy = Float32Array.from(input);
    const out = phraseGain(input);
    expect(out).not.toBe(input);
    expect(Array.from(input)).toEqual(Array.from(copy));
  });

  describe('parity with the spike gain rule', () => {
    const INDEX = [0, 1, 100, 319, 320, 1600, 2500, 3000, 3336];
    const make = (kind: number): Float32Array => {
      const x = new Float32Array(3337);
      for (let t = 0; t < x.length; t += 1) {
        if (kind === 0) x[t] = 0.004 * Math.sin(t * 0.05) * (1 + Math.sin(t * 0.003));
        else if (kind === 1)
          x[t] = 0.01 * Math.sin(t * 0.11) + 0.02 * Math.sin(t * 0.013) * (t > 1500 ? 1 : 0);
        else x[t] = 0.03 * Math.cos(t * 0.07) * (t < 2000 ? 1 : 0.3);
      }
      return x;
    };
    const expected: number[][] = [
      [
        0.0, 0.002207766054198146, -0.05471312999725342, -0.019185025244951248,
        -0.023066844791173935, -0.00016788445645943284, -0.05258066579699516, -0.04445956274867058,
        -0.0057640778832137585,
      ],
      [
        0.0, 0.00402161804959178, -0.03663364052772522, -0.01859806478023529, -0.021950487047433853,
        0.07064290344715118, 0.02834942378103733, 0.06576569378376007, -0.021354123950004578,
      ],
      [
        0.0843299999833107, 0.08412347733974457, 0.0635765790939331, -0.07953475415706635,
        -0.07737936079502106, 0.03845187649130821, 0.01514105312526226, -0.022361217066645622,
        0.012760067358613014,
      ],
    ];
    it.each([0, 1, 2])('ArrayMatchesPhraseGain%i', (kind) => {
      const out = phraseGain(make(kind));
      INDEX.forEach((at, n) => expect(out[at]).toBeCloseTo(expected[kind][n], 5));
    });
  });
});
