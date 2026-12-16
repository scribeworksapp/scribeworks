import { describe, expect, it } from 'vitest';
import { QUIET_PHRASE_DB, isNoiseLine } from './noiseLines';

const SPEAKING = -20;
const QUIET = QUIET_PHRASE_DB - 4;

describe('isNoiseLine', () => {
  it('BracketedLabelsAreDropped', () => {
    const labels = [
      '[static]',
      '(saw buzzing',
      '[BLANK_AUDIO]',
      '[MUSIC PLAYING]',
      '(upbeat music)',
      '  (laughs)  ',
      '[no audio',
      '(speaking in foreign language)',
    ];
    for (const label of labels) {
      expect(isNoiseLine(label, SPEAKING)).toBe(true);
      expect(isNoiseLine(label, null)).toBe(true);
    }
  });

  it('QuietThankYouIsDropped', () => {
    expect(isNoiseLine('Thank you.', QUIET)).toBe(true);
    expect(isNoiseLine('thanks for watching!', QUIET)).toBe(true);
    expect(isNoiseLine('>> Thank you very much.', QUIET)).toBe(true);
  });

  it('ThankYouAtSpeakingLevelStays', () => {
    expect(isNoiseLine('Thank you.', SPEAKING)).toBe(false);
    expect(isNoiseLine('Thanks for watching!', SPEAKING)).toBe(false);
  });

  it('UnknownLevelNeverDropsASilencePhrase', () => {
    expect(isNoiseLine('Thank you.', null)).toBe(false);
  });

  it('LabelInsideRealSpeechStays', () => {
    expect(isNoiseLine('we heard [laughs] it', null)).toBe(false);
    expect(isNoiseLine('so (um) yes', QUIET)).toBe(false);
  });

  it('LabelThenWordsStays', () => {
    expect(isNoiseLine('(speaking softly) hello there', QUIET)).toBe(false);
    expect(isNoiseLine('[laughs] that was good', null)).toBe(false);
  });

  it('LongUnclosedLabelStays', () => {
    expect(isNoiseLine('(one two three four five', null)).toBe(false);
    expect(isNoiseLine('(one two three four', null)).toBe(true);
  });

  it('EmptyTextIsDropped', () => {
    expect(isNoiseLine('', SPEAKING)).toBe(true);
    expect(isNoiseLine('   ', null)).toBe(true);
    expect(isNoiseLine('...', SPEAKING)).toBe(true);
    expect(isNoiseLine('-', null)).toBe(true);
  });

  it('ThresholdBoundaryIsExclusive', () => {
    expect(isNoiseLine('Thank you.', QUIET_PHRASE_DB)).toBe(false);
    expect(isNoiseLine('Thank you.', QUIET_PHRASE_DB - 0.01)).toBe(true);
  });

  it('OtherQuietSpeechStays', () => {
    expect(isNoiseLine('Thank you for the update on this.', QUIET)).toBe(false);
    expect(isNoiseLine('ขอบคุณครับ', QUIET)).toBe(false);
  });
});
