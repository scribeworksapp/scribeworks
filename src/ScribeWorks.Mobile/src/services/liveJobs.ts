import type { LiveJobs } from '../core/headStart/LiveJobs';
import type { EngineTurn } from '../core/headStart/engineTurn';
import type { SpeakerEngine } from '../core/speakers/SpeakerEngine';
import type { ModelDownloads, ModelStore } from '../core/transcribe/ModelStore';
import type { VocabularyStore } from '../core/vocabulary/VocabularyStore';
import { expoLiveAudioFiles } from '../headStart/expoLiveAudioFiles';
import { createLiveAudioReader } from '../headStart/liveAudioReader';
import { createLiveJobs as createHeadStartLiveJobs } from '../headStart/liveJobs';
import { createVocabularyDecoder } from './transcriber';

export interface LiveJobsDeps {
  // The speaker engine as it is, not the one the stages use: the jobs take the turn themselves, as 'live'.
  speakerEngine: SpeakerEngine;
  turn: EngineTurn;
  models: ModelStore;
  speakerModels: ModelDownloads;
  vocabularyStore: VocabularyStore;
}

export function createLiveJobs(deps: LiveJobsDeps): LiveJobs {
  return createHeadStartLiveJobs({
    diarizer: deps.speakerEngine.diarizer,
    turn: deps.turn,
    models: deps.models,
    speakerModels: deps.speakerModels,
    reader: createLiveAudioReader(expoLiveAudioFiles),
    createDecoder: createVocabularyDecoder(deps.vocabularyStore),
  });
}
