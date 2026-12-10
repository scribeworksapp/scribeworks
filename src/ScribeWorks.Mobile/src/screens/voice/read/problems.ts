import { ApiFailure } from '../../../core/upload/RecordingsApi';
import { voiceErrorCode } from '../../../core/voice/voiceErrorCode';

// One plain line for a person, never a code. A fatal problem has nothing to retry, so only a way out is offered.
export interface Problem {
  line: string;
  action?: 'settings' | 'back';
  fatal?: boolean;
}

export const busyProblem: Problem = {
  line: 'A recording is running. Stop it before you make your voice profile.',
};

export const deniedProblem: Problem = {
  line: "ScribeWorks can't use the microphone. Allow it in Settings.",
  action: 'settings',
};

const expired: Problem = {
  line: 'This attempt has expired. Start again from Voice profile.',
  action: 'back',
  fatal: true,
};

const off: Problem = {
  line: 'Voice profiles are off on this server.',
  action: 'back',
  fatal: true,
};

const generic: Problem = { line: 'Something went wrong. Try again.' };

const isOffline = (error: unknown) => error instanceof ApiFailure && error.kind === 'offline';

// A part's upload failed.
export function chunkProblem(error: unknown, step: number): Problem {
  if (isOffline(error)) return { line: `Couldn't send part ${step}. Check your connection.` };
  switch (voiceErrorCode(error)) {
    case 'bad_audio':
      return { line: `That recording couldn't be read. Read part ${step} again.` };
    case 'consent_unknown':
      return expired;
    case 'voice_profiles_off':
      return off;
    default:
      return generic;
  }
}

// Making the profile failed. `lastStep` is the part to read again when there wasn't enough speech.
export function createProblem(error: unknown, lastStep: number): Problem {
  if (isOffline(error)) return { line: "Couldn't reach the server. Check your connection." };
  switch (voiceErrorCode(error)) {
    case 'not_enough_speech':
      return { line: `Not enough speech yet. Read part ${lastStep} again a little more slowly.` };
    case 'consent_unknown':
      return expired;
    case 'voice_profiles_off':
      return off;
    default:
      return generic;
  }
}

export const notEnoughSpeech = (error: unknown) => voiceErrorCode(error) === 'not_enough_speech';

// Test it failed.
export function testProblem(error: unknown): Problem {
  if (isOffline(error)) return { line: "Couldn't send your clip. Check your connection." };
  switch (voiceErrorCode(error)) {
    case 'no_profile':
      return { line: "You don't have a voice profile yet." };
    case 'bad_audio':
      return { line: "That recording couldn't be read. Try again." };
    case 'voice_profiles_off':
      return off;
    default:
      return generic;
  }
}
