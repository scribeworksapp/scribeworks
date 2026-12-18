// The 409 codes a Settings > Transcription write answers with, in words. The client puts the server's code in
// ApiError.message.
const WORDS: Record<string, string> = {
  model_in_use:
    'A recording is being transcribed with this model right now. Try again when it has finished.',
  not_downloaded: 'This model is not on the server yet. Download it first, then offer it.',
  too_big: "This server doesn't have enough memory to run this model.",
};

export function transcriptionErrorText(error: unknown): string {
  const code = error instanceof Error ? error.message : '';
  if (code === '' || code.startsWith('Request failed')) return 'That did not work. Try again.';
  return WORDS[code] ?? code;
}
