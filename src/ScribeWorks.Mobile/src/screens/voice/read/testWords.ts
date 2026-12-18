import type { VoiceTestStrength } from '../../../core/voice/types';

export interface TestWords {
  // The pill's word.
  pill: string;
  heading: string;
  line: string;
}

// The words for Test it's result, the same ones the web shows. Never a number.
const words: Record<Exclude<VoiceTestStrength, 'unknown'>, TestWords> = {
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

// A strength this build doesn't know shows the server's own label, with no claim about how good it is.
export function testWords(strength: VoiceTestStrength, label = ''): TestWords {
  if (strength === 'unknown') return { pill: label, heading: 'Test result', line: '' };
  return words[strength];
}
