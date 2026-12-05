import { describe, expect, it } from 'vitest';
import { addEmails, splitEmails } from './parseEmails';

describe('parseEmails', () => {
  it('splitEmails_WhenPastedLines_ShouldSplitOnEveryKindOfSeparator', () => {
    expect(splitEmails('a@x.example\nb@x.example, c@x.example;  d@x.example\n')).toEqual([
      'a@x.example',
      'b@x.example',
      'c@x.example',
      'd@x.example',
    ]);
  });

  it('addEmails_WhenRepeated_ShouldKeepTheFirst', () => {
    expect(addEmails(['a@x.example'], ['A@x.example', 'b@x.example'])).toEqual([
      'a@x.example',
      'b@x.example',
    ]);
  });
});
