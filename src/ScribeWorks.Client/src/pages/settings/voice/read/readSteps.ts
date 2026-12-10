import { ApiError } from '../../../../api/client';
import type { TestStrength, VoiceErrorCode } from '../../../../api/voiceProfileTypes';

export const PART_COUNT = 3;
// A part stops by itself after this long, and Test it after TEST_MS (durations, not dates).
export const PART_MS = 12_000;
export const TEST_MS = 8_000;

export type StepStatus = 'done' | 'current' | 'todo';

export const wholeSeconds = (ms: number) => Math.round(ms / 1000);

export const stepStatus = (part: number, current: number): StepStatus =>
  part < current ? 'done' : part === current ? 'current' : 'todo';

const percent = (value: number, of: number) =>
  of <= 0 ? 0 : Math.min(100, Math.max(0, (value / of) * 100));

// Width of the bar and place of the "at least" mark, both in percent of what is needed.
export const barPct = (totalSpeechMs: number, neededMs: number) => percent(totalSpeechMs, neededMs);
export const markPct = (minimumMs: number, neededMs: number) => percent(minimumMs, neededMs);

export const partKeptLabel = (step: number, speechMs: number) =>
  `Part ${step} kept · ${wholeSeconds(speechMs)} s`;

export const speechSoFarLabel = (totalSpeechMs: number, neededMs: number | null) =>
  neededMs === null
    ? `${wholeSeconds(totalSpeechMs)} s`
    : `${wholeSeconds(totalSpeechMs)} of ${wholeSeconds(neededMs)} s`;

const knownCodes: ReadonlySet<string> = new Set<VoiceErrorCode>([
  'voice_profiles_off',
  'consent_incomplete',
  'consent_outdated',
  'consent_unknown',
  'bad_audio',
  'not_enough_speech',
  'no_profile',
]);

// The code a 4xx answer carries, or 'failed' for a network error, a 5xx or a code nobody here handles.
export function errorCode(error: unknown): VoiceErrorCode | 'failed' {
  if (error instanceof ApiError && error.status < 500 && knownCodes.has(error.message)) {
    return error.message as VoiceErrorCode;
  }
  return 'failed';
}

// What a person can do about a problem: send the same audio again, read the part again, start again from the
// consent (closes the flow), or nothing.
export type ProblemAction = 'retry' | 'again' | 'restart' | 'none';

export type Problem = { message: string; action: ProblemAction };

export type ReadPhase = 'send' | 'create';

export function readProblem(
  code: VoiceErrorCode | 'failed',
  step: number,
  phase: ReadPhase,
): Problem {
  switch (code) {
    case 'voice_profiles_off':
      return { message: 'Voice profiles were turned off on this server.', action: 'none' };
    case 'consent_unknown':
    case 'consent_incomplete':
    case 'consent_outdated':
      return { message: 'This took too long. Start again.', action: 'restart' };
    case 'bad_audio':
      return {
        message: `We couldn't use that recording. Read part ${step} again.`,
        action: 'again',
      };
    case 'not_enough_speech':
      return { message: `Too little speech — read part ${PART_COUNT} again`, action: 'again' };
    default:
      return {
        message:
          phase === 'send'
            ? `Couldn't send part ${step}. Check your connection.`
            : "Couldn't make your profile. Check your connection.",
        action: 'retry',
      };
  }
}

export const micDeniedMessage =
  "The microphone is blocked. Allow it in your browser's site settings, then try again.";
export const micUnsupportedMessage = "This browser can't record audio. Try another browser.";

export function testProblem(code: VoiceErrorCode | 'failed'): string {
  switch (code) {
    case 'no_profile':
      return "You don't have a voice profile yet.";
    case 'voice_profiles_off':
      return 'Voice profiles were turned off on this server.';
    case 'bad_audio':
      return "We couldn't use that recording. Try again.";
    default:
      return "Couldn't test it. Check your connection.";
  }
}

export const strengthWords: Record<TestStrength, { heading: string; line: string }> = {
  strong: { heading: 'That sounds like you', line: 'You should be labelled reliably.' },
  ok: {
    heading: 'Probably you',
    line: "If you're missed in recordings, make it again somewhere quieter.",
  },
  weak: {
    heading: "Doesn't sound much like your profile",
    line: 'Try again closer to the microphone, or make it again.',
  },
};
