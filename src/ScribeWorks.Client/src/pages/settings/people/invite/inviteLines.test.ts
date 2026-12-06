import { describe, expect, it } from 'vitest';
import { copyAllText, namePart, skippedText } from './inviteLines';

describe('inviteLines', () => {
  it('copyAllText_WhenTwoLinks_ShouldGiveOneLineEach', () => {
    const link = (email: string, url: string) => ({ inviteId: 'i', email, url, expiresLabel: '' });
    expect(
      copyAllText([
        link('a@x.example', 'https://s/invite/1'),
        link('b@x.example', 'https://s/invite/2'),
      ]),
    ).toBe('a@x.example: https://s/invite/1\nb@x.example: https://s/invite/2');
  });

  it('skippedText_WhenEachReason_ShouldExplainIt', () => {
    expect(skippedText({ email: 'a@x.example', reason: 'already_member' })).toBe(
      'a@x.example is already a member',
    );
    expect(skippedText({ email: 'nope', reason: 'invalid_email' })).toBe(
      "nope isn't an email address",
    );
    expect(namePart('mia.chen@acme.example')).toBe('mia.chen');
  });
});
