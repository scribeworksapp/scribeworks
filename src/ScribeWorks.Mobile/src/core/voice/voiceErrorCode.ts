import { ApiFailure } from '../upload/RecordingsApi';

// The app's HTTP clients turn a V2 error { "error": "<code>" } into an ApiFailure whose message is `<code> (<status>)`.
const coded = /^([a-z][a-z0-9_]*) \(\d{3}\)$/;

export function voiceErrorCode(error: unknown): string | null {
  if (!(error instanceof ApiFailure) || error.kind === 'offline') return null;
  return coded.exec(error.message)?.[1] ?? null;
}
