import { describe, expect, test } from 'vitest';
import { wordLabel, wordStartAt, wordStarts } from './wordAt';

const text = 'Then we decide on the copy. Sounds good, I’ll set it up.';

describe('wordStartAt', () => {
  test('WordStartAt_WhenTheCaretIsInsideAWord_ShouldGiveWhereThatWordStarts', () => {
    expect(wordStartAt(text, text.indexOf('ounds'))).toBe(text.indexOf('Sounds'));
    expect(wordStartAt(text, text.indexOf('Sounds'))).toBe(text.indexOf('Sounds'));
  });

  test('WordStartAt_WhenTheCaretIsAtTheEndOfAWord_ShouldGiveThatWord', () => {
    expect(wordStartAt(text, text.indexOf('Sounds') + 'Sounds'.length)).toBe(
      text.indexOf('Sounds'),
    );
  });

  test('WordStartAt_WhenTheCaretIsInSpacesBetweenWords_ShouldGiveTheNextWord', () => {
    expect(wordStartAt('one  two', 4)).toBe(5);
  });

  test('WordStartAt_OnTheFirstWord_ShouldGiveNoSplit', () => {
    expect(wordStartAt(text, 0)).toBeNull();
    expect(wordStartAt(text, 2)).toBeNull();
    expect(wordStartAt('  hello there', 3)).toBeNull();
  });

  test('WordStartAt_InTrailingSpaces_ShouldGiveNoSplit', () => {
    expect(wordStartAt('one two  ', 8)).toBeNull();
    expect(wordStartAt('one two  ', 9)).toBeNull();
  });

  test('WordStartAt_WithPunctuation_ShouldKeepItWithItsWord', () => {
    expect(wordStartAt('so, “yes”, then', 5)).toBe(4);
    expect(wordStartAt('so, “yes”, then', 8)).toBe(4);
  });

  test('WordStartAt_WithAnOffsetOutsideTheText_ShouldStayInsideIt', () => {
    expect(wordStartAt('one two', 99)).toBe(4);
    expect(wordStartAt('one two', -3)).toBeNull();
    expect(wordStartAt('   ', 1)).toBeNull();
  });
});

describe('wordStarts', () => {
  test('WordStarts_ShouldListEveryWordAfterTheFirst', () => {
    expect(wordStarts(' one two  three')).toEqual([5, 10]);
  });
});

describe('wordLabel', () => {
  test('WordLabel_ShouldDropPunctuationAroundTheWord', () => {
    expect(wordLabel('so “yes”, then', 3)).toBe('yes');
    expect(wordLabel('a — b', 2)).toBe('—');
  });
});
