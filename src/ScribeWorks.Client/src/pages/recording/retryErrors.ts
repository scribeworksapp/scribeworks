import { ApiError } from '../../api/client';

const FAILED = 'That did not work. Try again.';

// The 409 codes of the retry route, in words. The client puts the server's code in ApiError.message.
const WORDS: Record<string, string> = {
  transcript_busy: 'This recording is being worked on right now. Try again when that has finished.',
  no_audio_on_server:
    'The server does not have the audio of this recording. Transcribe it on your phone instead.',
  server_transcription_off:
    'Transcribing on the server is turned off. Transcribe this recording on your phone instead.',
};

export function retryErrorText(error: unknown): string {
  // Anything else is the browser's own text about the network.
  const code = error instanceof ApiError ? error.message : '';
  if (code === '' || code.startsWith('Request failed')) return FAILED;
  // A code without words of its own (snake_case) means nothing to a person; a sentence from the server does.
  return WORDS[code] ?? (/^[a-z]+(_[a-z]+)*$/.test(code) ? FAILED : code);
}
