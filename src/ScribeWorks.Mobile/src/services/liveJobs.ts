import type { LiveJobs } from '../core/headStart/LiveJobs';
import type { EngineTurn } from '../core/headStart/engineTurn';
import type { SpeakerEngine } from '../core/speakers/SpeakerEngine';
import type { ModelDownloads, ModelStore } from '../core/transcribe/ModelStore';
import type { VocabularyStore } from '../core/vocabulary/VocabularyStore';

export interface LiveJobsDeps {
  // The speaker engine as it is, not the one the stages use: the jobs take the turn themselves, as 'live'.
  speakerEngine: SpeakerEngine;
  turn: EngineTurn;
  models: ModelStore;
  speakerModels: ModelDownloads;
  vocabularyStore: VocabularyStore;
}

// TODO: the real jobs (C3) replace this stand-in; until then every job rejects.
export function createLiveJobs(deps: LiveJobsDeps): LiveJobs {
  void deps;
  const notBuilt = () => new Error('Not built yet');
  return {
    findSpeakers: () => Promise.reject(notBuilt()),
    transcription: () => ({ advance: () => Promise.reject(notBuilt()) }),
  };
}
