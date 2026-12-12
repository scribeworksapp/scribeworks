import { describe, expect, it } from 'vitest';
import type { Segment } from '../recordings/types';
import { languageShares, mainLanguage } from './heard';

const english =
  'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen';
// 18 Thai characters with no spaces: 4 speech words at 4.5 characters a word.
const thai = 'สวัสดี'.repeat(3);

function line(text: string, language?: string): Segment {
  return { startMs: 0, endMs: 1000, text, ...(language && { language }) };
}

describe('languageShares', () => {
  it('gives an English and Thai mix 81 and 19 percent', () => {
    const shares = languageShares([line(english, 'en'), line(thai, 'th')]);

    expect(shares.map((s) => s.code)).toEqual(['en', 'th']);
    expect(Math.round(shares[0].share * 100)).toBe(81);
    expect(Math.round(shares[1].share * 100)).toBe(19);
  });

  it('does not count Thai without spaces as one word', () => {
    const [only, other] = languageShares([line(thai, 'th'), line('hello there', 'en')]);

    expect(only.code).toBe('th');
    expect(other.code).toBe('en');
    expect(only.share).toBeCloseTo(4 / 6);
  });

  it('puts the larger share first and keeps first-appearance order for equal ones', () => {
    expect(
      languageShares([line('a b', 'en'), line('c d', 'de'), line('e f g', 'fr')]).map(
        (s) => s.code,
      ),
    ).toEqual(['fr', 'en', 'de']);
  });

  it('leaves lines without a language out of the total', () => {
    expect(languageShares([line('a b c d', 'en'), line('x y z')])).toEqual([
      { code: 'en', share: 1 },
    ]);
    expect(languageShares([line('x y z')])).toEqual([]);
  });
});

describe('mainLanguage', () => {
  it('is the largest share', () => {
    expect(
      mainLanguage([line(english, 'en'), line(thai, 'th')], [{ fromMs: 0, codes: ['th'] }]),
    ).toBe('en');
  });

  it('falls back to the first code of the spans', () => {
    expect(
      mainLanguage(
        [line('x')],
        [
          { fromMs: 0, codes: [] },
          { fromMs: 5000, codes: ['th', 'en'] },
        ],
      ),
    ).toBe('th');
  });

  it('is und with no languages at all', () => {
    expect(mainLanguage([], [])).toBe('und');
    expect(mainLanguage([line('x')], [{ fromMs: 0, codes: [] }])).toBe('und');
  });
});
