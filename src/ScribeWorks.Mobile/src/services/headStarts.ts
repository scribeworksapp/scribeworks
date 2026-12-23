import type { LockCardNative } from '../../modules/lock-card';
import type { HeadStartRunner, HeadStartStore } from '../core/headStart/HeadStart';
import type { HeadStartRules } from '../core/headStart/HeadStartRules';
import type { LiveJobs } from '../core/headStart/LiveJobs';
import type { LanguageSpan } from '../core/languages/spans';
import type { RecordingsRepo } from '../core/recordings/RecordingsRepo';
import type { StoredSpeakerSettings } from '../speakers/storedSpeakerSettings';
import type { ModelDownloads, ModelStore } from '../core/transcribe/ModelStore';

export interface HeadStartsDeps {
  lockCard: LockCardNative;
  repo: RecordingsRepo;
  rules: HeadStartRules;
  jobs: LiveJobs;
  store: HeadStartStore;
  models: ModelStore;
  speakerModels: ModelDownloads;
  speakerSettings: StoredSpeakerSettings;
  // The languages of the recording in progress by time.
  languages(): readonly LanguageSpan[];
}

// TODO: the real runner (C2, C8) replaces this stand-in; until then there is no head start for any recording.
export function createHeadStarts(deps: HeadStartsDeps): HeadStartRunner {
  void deps;
  return {
    finish: async () => null,
    clear: async () => undefined,
    start: () => () => undefined,
  };
}
