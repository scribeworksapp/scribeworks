import { describe, expect, it } from 'vitest';
import { speakersSummaryText } from './speakersText';

describe('SpeakersSummaryNamesWhereAndYourVoice', () => {
  it.each([
    [true, 'none', 'On this phone · no voice yet'],
    [false, 'ready', 'On your server · your voice set up'],
    [true, 'needs_remake', 'On this phone · your voice needs making again'],
    [true, 'needs_consent', 'On this phone · your voice needs signing again'],
    [false, 'off', 'On your server'],
    [true, 'unknown', 'On this phone'],
    [true, null, 'On this phone'],
  ] as const)('onPhone=%s voice=%s', (onPhone, voice, text) => {
    expect(speakersSummaryText(onPhone, voice)).toBe(text);
  });
});
