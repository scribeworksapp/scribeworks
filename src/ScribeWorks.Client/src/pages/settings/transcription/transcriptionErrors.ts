import { ApiError } from '../../../api/client';

const FAILED = 'That did not work. Try again.';

// The 409 codes a Settings > Transcription write answers with, in words. The client puts the server's code in
// ApiError.message.
const WORDS: Record<string, string> = {
  model_in_use:
    'A recording is being transcribed with this model right now. Try again when it has finished.',
  not_downloaded: 'This model is not on the server yet. Download it first, then offer it.',
  not_offered: 'People are not offered this model. Offer it first, then make it the default.',
  too_big: "This server doesn't have enough memory to run this model.",
};

export function transcriptionErrorText(error: unknown): string {
  // Anything else is the browser's own text about the network.
  const code = error instanceof ApiError ? error.message : '';
  if (code === '' || code.startsWith('Request failed')) return FAILED;
  // A code without words of its own (snake_case) means nothing to a person; a sentence from the server does.
  return WORDS[code] ?? (/^[a-z]+(_[a-z]+)*$/.test(code) ? FAILED : code);
}
