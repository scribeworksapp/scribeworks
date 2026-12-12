import { describe, expect, it } from 'vitest';
import {
  heardNames,
  languageDetails,
  lineTags,
  partText,
  partWidths,
  sharePercents,
} from './languageSummary';

const seg = (text: string, language?: string) => ({ startMs: 0, endMs: 1, text, language });
const thai = 'สวัสดีครับ'.repeat(1);

describe('lineTags', () => {
  it('ShouldTagOnlyLinesOutsideTheMainLanguageWhenMixed', () => {
    const tags = lineTags([
      seg('hello there my friend', 'en'),
      seg(thai, 'th'),
      seg('no language'),
    ]);
    expect(tags).toEqual([null, 'TH', null]);
  });
  it('ShouldNotTagAThaiOnlyRecording', () => {
    expect(lineTags([seg(thai, 'th'), seg(thai, 'th')])).toEqual([null, null]);
  });
  it('ShouldNotTagLinesWithoutLanguages', () => {
    expect(lineTags([seg('a b c'), seg('d e f')])).toEqual([null, null]);
  });
});

describe('heardNames', () => {
  it('ShouldListLargestShareFirst', () => {
    expect(
      heardNames([seg(thai.repeat(4), 'th'), seg('one two three', 'en'), seg('x y', 'en')]),
    ).toBe('Thai, English');
  });
  it('ShouldBeNullWithoutLineLanguages', () => {
    expect(heardNames([seg('a')])).toBeNull();
  });
});

describe('sharePercents', () => {
  it('ShouldAddUpTo100', () => {
    const p = sharePercents([
      { code: 'en', share: 1 / 3 },
      { code: 'th', share: 1 / 3 },
      { code: 'fr', share: 1 / 3 },
    ]);
    expect(p.reduce((a, b) => a + b.percent, 0)).toBe(100);
  });
  it('ShouldMarkUnderOnePercent', () => {
    const p = sharePercents([
      { code: 'en', share: 0.996 },
      { code: 'th', share: 0.004 },
    ]);
    expect(p).toEqual([
      { code: 'en', percent: 100, under1: false },
      { code: 'th', percent: 0, under1: true },
    ]);
  });
});

describe('languageDetails', () => {
  it('ShouldBeNullWithoutSpans', () => {
    expect(languageDetails(undefined, [], 1000)).toBeNull();
  });
  it('ShouldListWhatWasOnWhenLinesHaveNoLanguage', () => {
    const d = languageDetails([{ fromMs: 0, codes: ['en'] }], [seg('a')], 5000);
    expect(d).toMatchObject({ count: 1, names: 'English', heard: null, main: null });
  });
});

describe('partText', () => {
  const english = { short: 'EN', name: 'English' };
  it('ShouldShowTheNameWhenItFits', () => {
    expect(partText(english, 300)).toBe('English');
  });
  it('ShouldShowTheCodeAtTheMinimumWidth', () => {
    expect(partText(english, 44)).toBe('EN');
  });
  it('ShouldKeepCodesForTwoOrMoreLanguages', () => {
    expect(partText({ short: 'EN + TH', name: 'EN + TH' }, 400)).toBe('EN + TH');
  });
});

describe('partWidths', () => {
  const parts = [
    { fromMs: 0, toMs: 100, short: 'EN + TH', name: 'EN + TH', multiple: true },
    { fromMs: 100, toMs: 1000, short: 'EN', name: 'English', multiple: false },
  ];
  it('ShouldShareTheBarBySpanLengthWithAMinimum', () => {
    expect(partWidths(parts, 300, 44)).toEqual([44, 270]);
  });
});
