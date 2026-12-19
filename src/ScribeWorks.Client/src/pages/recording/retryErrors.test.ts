import { expect, test } from 'vitest';
import { ApiError } from '../../api/client';
import { retryErrorText } from './retryErrors';

test.each([
  [
    'transcript_busy',
    'This recording is being worked on right now. Try again when that has finished.',
  ],
  [
    'no_audio_on_server',
    'The server does not have the audio of this recording. Transcribe it on your phone instead.',
  ],
  [
    'server_transcription_off',
    'Transcribing on the server is turned off. Transcribe this recording on your phone instead.',
  ],
  ['some_new_code', 'That did not work. Try again.'],
  ['Request failed (502)', 'That did not work. Try again.'],
  ['Not allowed for this recording.', 'Not allowed for this recording.'],
])('RetryErrorText_%s_ReadsAsASentence', (message, expected) => {
  expect(retryErrorText(new ApiError(message, 409))).toBe(expected);
});

test('RetryErrorText_NetworkFailure_IsNotTheBrowsersOwnText', () => {
  expect(retryErrorText(new TypeError('Failed to fetch'))).toBe('That did not work. Try again.');
});
