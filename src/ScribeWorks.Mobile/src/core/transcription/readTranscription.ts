import { known } from '../compat/known';
import { readServerTranscription } from '../recordings/readRecordingPage';
import type { ServerTranscriptionStatus } from '../upload/RecordingsApi';
import { speechModelPlaces, type TranscriptionOptions } from './TranscriptionApi';

// The reply is parsed JSON, so each closed set goes through `known` before any screen sees it.
export function readOptions(reply: TranscriptionOptions): TranscriptionOptions {
  return {
    ...reply,
    models: reply.models?.map((model) => ({
      ...model,
      where: known(speechModelPlaces, model.where),
    })),
  };
}

export function readStatus(reply: ServerTranscriptionStatus): ServerTranscriptionStatus {
  return readServerTranscription(reply);
}
