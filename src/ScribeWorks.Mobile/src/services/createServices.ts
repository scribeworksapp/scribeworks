import { createLiveConnection } from '@scribeworks/core';
import { createAi } from './ai';
import { createApi } from './api';
import { createDecoder } from './decoder';
import { createDiarizeStage } from './diarizeStage';
import { createDeviceDiscovery } from './deviceDiscovery';
import { createDeviceSources } from './deviceSources';
import { createCardPermission } from './cardPermission';
import { createLockStart } from './lockStart';
import { createLockCardPresenter } from './lockCardPresenter';
import { createLockedSync } from './lockedSync';
import { createLockedSyncSettings } from './lockedSyncSettings';
import { createMic } from './mic';
import { createMobileDataOnce } from './mobileDataOnce';
import { createModels } from './models';
import { createNearbyDevices } from './nearbyDevices';
import { createPendingNames } from './pendingNames';
import { createPipeline } from './pipeline';
import { createPower } from './power';
import { createRepo } from './repo';
import type { Services } from './Services';
import { createSession } from './session';
import { createSources } from './sources';
import { createSpeakerEngine } from './speakerEngine';
import { createSpeakerModels } from './speakerModels';
import { createSpeakerRetry } from './speakerRetry';
import { createSpeakerRerun } from './speakerRerun';
import { createSpeakerSettings } from './speakerSettings';
import { createSpeakers } from './speakers';
import { createThermal } from './thermal';
import { createTranscribeStage } from './transcribeStage';
import { createTranscriber } from './transcriber';
import { createUploadSettings } from './uploadSettings';
import { createUploadStage } from './uploadStage';
import { createVocabularyStore, createVocabularySync } from './vocabulary';
import { createAgents } from './agents';
import { createVoicePrintStore } from './voicePrintStore';
import { createVoicePrintSync } from './voicePrintSync';
import { createVoiceProfileApi } from './voiceProfileApi';
import { createWebhooks } from './webhooks';
import { createFileWindowStore } from '../speakers/fileWindowStore';
import { createExpoWindowFiles } from '../speakers/expoWindowFiles';

// The app's services, one factory file each.
export function createServices(): Services {
  const session = createSession();
  const api = createApi(session);
  const uploadSettings = createUploadSettings();
  const vocabularyStore = createVocabularyStore();
  const transcriber = createTranscriber(vocabularyStore);
  const decoder = createDecoder();
  const power = createPower();
  const models = createModels();
  const thermal = createThermal();
  const mobileDataOnce = createMobileDataOnce();
  const transcribeStage = createTranscribeStage({ transcriber, decoder, models, power, thermal });
  const speakerWindows = createFileWindowStore(createExpoWindowFiles());
  const speakerModels = createSpeakerModels();
  const speakerSettings = createSpeakerSettings();
  const repo = createRepo();
  const speakerEngine = createSpeakerEngine();
  const voicePrints = createVoicePrintStore();
  const voiceProfile = createVoiceProfileApi(session);
  const diarizeDeps = {
    repo,
    decoder,
    engine: speakerEngine,
    windows: speakerWindows,
    speakerModels,
    speakerSettings,
    power,
    thermal,
    voicePrints,
  };
  const diarizeStage = createDiarizeStage(diarizeDeps);
  const uploadStage = createUploadStage(api, uploadSettings, speakerWindows, mobileDataOnce);
  const pipeline = createPipeline({ stages: [diarizeStage, transcribeStage, uploadStage] });
  const cardPermission = createCardPermission();
  const speakers = createSpeakers(session);
  return {
    repo,
    api,
    speakers,
    pendingNames: createPendingNames(),
    webhooks: createWebhooks(session),
    agents: createAgents(session),
    ai: createAi(session),
    session,
    transcriber,
    decoder,
    power,
    models,
    uploadSettings,
    nearbyDevices: createNearbyDevices(),
    deviceSources: createDeviceSources(pipeline),
    deviceDiscovery: createDeviceDiscovery(),
    sources: createSources(),
    pipeline,
    mic: createMic(repo, pipeline),
    cardPermission,
    lockStart: createLockStart(cardPermission),
    transcribeStage,
    uploadStage,
    diarizeStage,
    speakerModels,
    speakerSettings,
    speakerWindows,
    speakerRerun: createSpeakerRerun(repo, speakerWindows, api, speakers, voicePrints),
    speakerRetry: createSpeakerRetry({ ...diarizeDeps, api }),
    vocabularyStore,
    syncVocabulary: createVocabularySync(session, api, vocabularyStore),
    voiceProfile,
    voicePrints,
    syncVoicePrint: createVoicePrintSync(session, voiceProfile, voicePrints),
    lockedSync: createLockedSync(),
    lockedSyncSettings: createLockedSyncSettings(),
    thermal,
    mobileDataOnce,
    lockCardPresenter: createLockCardPresenter(),
    live: createLiveConnection,
  };
}
