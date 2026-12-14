import { describe, expect, it } from 'vitest';
import { testWords } from './testWords';

describe('testWords', () => {
  it('maps each strength to its pill, heading and line', () => {
    expect(testWords('strong')).toEqual({
      pill: 'Strong',
      heading: 'That sounds like you',
      line: 'You should be labelled reliably.',
    });
    expect(testWords('ok')).toEqual({
      pill: 'OK',
      heading: 'Probably you',
      line: "If you're missed in recordings, make it again somewhere quieter.",
    });
    expect(testWords('weak')).toEqual({
      pill: 'Weak',
      heading: "Doesn't sound much like your profile",
      line: 'Try again closer to the microphone, or make it again.',
    });
  });

  it('has no digit in any output', () => {
    for (const strength of ['strong', 'ok', 'weak'] as const) {
      const { pill, heading, line } = testWords(strength);
      expect(`${pill} ${heading} ${line}`).not.toMatch(/\d/);
    }
  });

  it("shows the server's label for a strength it doesn't know", () => {
    expect(testWords('unknown', 'Very strong match')).toEqual({
      pill: 'Very strong match',
      heading: 'Test result',
      line: '',
    });
  });
});
