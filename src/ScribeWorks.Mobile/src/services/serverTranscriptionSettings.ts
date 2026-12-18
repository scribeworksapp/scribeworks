import type { ServerTranscriptionSettingsStore } from '../core/transcription/ServerTranscriptionSettings';
import { createStoredServerTranscriptionSettings } from '../core/transcription/storedServerTranscriptionSettings';
import { createFileServerTranscriptionSettingsPort } from '../transcription/fileServerTranscriptionSettings';

export function createServerTranscriptionSettings(): ServerTranscriptionSettingsStore {
  return createStoredServerTranscriptionSettings(createFileServerTranscriptionSettingsPort());
}
