import type { RecordingsRepo } from '../core/recordings/RecordingsRepo';
import type { ServerTranscriptionSettingsStore } from '../core/transcription/ServerTranscriptionSettings';
import type { TranscriptionOptionsStore } from '../core/transcription/TranscriptionOptionsStore';

export interface TranscribeOnStampDeps {
  settings: ServerTranscriptionSettingsStore;
  options: TranscriptionOptionsStore;
}

// Wraps repo.add so a recording added while the person has server transcription on carries transcribeOn.
// TODO: wait for settings.ready and options.ready() (a recording can be added right after the app starts, offline), then stamp transcribeOn from the settings and the options (the picked model, or the server's default); until then every
// row passes through unchanged, so a person with server transcription off sees no difference.
export function withTranscribeOnStamp(
  repo: RecordingsRepo,
  deps: TranscribeOnStampDeps,
): RecordingsRepo {
  void deps;
  return repo;
}
