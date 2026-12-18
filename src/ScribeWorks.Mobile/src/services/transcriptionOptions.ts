import type { SessionStore } from '../core/session/SessionStore';
import type { TranscriptionApi } from '../core/transcription/TranscriptionApi';
import {
  createTranscriptionOptionsStore,
  type TranscriptionOptionsStore,
} from '../core/transcription/TranscriptionOptionsStore';

export function createTranscriptionOptions(
  api: TranscriptionApi,
  session: SessionStore,
): TranscriptionOptionsStore {
  return createTranscriptionOptionsStore(api, session);
}
