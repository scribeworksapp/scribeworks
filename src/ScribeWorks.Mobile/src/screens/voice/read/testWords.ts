import type { VoiceTestStrength } from '../../../core/voice/types';

export interface TestWords {
  // The pill's word.
  pill: 'Strong' | 'OK' | 'Weak';
  heading: string;
  line: string;
}

// The words for Test it's result, the same ones the web shows. Never a number.
const words: Record<VoiceTestStrength, TestWords> = {
  strong: {
    pill: 'Strong',
    heading: 'That sounds like you',
    line: 'You should be labelled reliably.',
  },
  ok: {
    pill: 'OK',
    heading: 'Probably you',
    line: "If you're missed in recordings, make it again somewhere quieter.",
  },
  weak: {
    pill: 'Weak',
    heading: "Doesn't sound much like your profile",
    line: 'Try again closer to the microphone, or make it again.',
  },
};

export function testWords(strength: VoiceTestStrength): TestWords {
  return words[strength];
}
