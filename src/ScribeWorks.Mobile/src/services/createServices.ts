import { createLiveConnection } from '@scribeworks/core';
import { createAi } from './ai';
import { createApi } from './api';
import { createDecoder } from './decoder';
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
import { createSpeakers } from './speakers';
import { createThermal } from './thermal';
import { createTranscribeStage } from './transcribeStage';
import { createTranscriber } from './transcriber';
import { createUploadSettings } from './uploadSettings';
import { createUploadStage } from './uploadStage';
import { createVocabularyStore, createVocabularySync } from './vocabulary';
import { createAgents } from './agents';
import { createWebhooks } from './webhooks';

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
  const uploadStage = createUploadStage(api, uploadSettings, mobileDataOnce);
  const pipeline = createPipeline({ stages: [transcribeStage, uploadStage] });
  const repo = createRepo();
  const cardPermission = createCardPermission();
  return {
    repo,
    api,
    speakers: createSpeakers(session),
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
    vocabularyStore,
    syncVocabulary: createVocabularySync(session, api, vocabularyStore),
    lockedSync: createLockedSync(),
    lockedSyncSettings: createLockedSyncSettings(),
    thermal,
    mobileDataOnce,
    lockCardPresenter: createLockCardPresenter(),
    live: createLiveConnection,
  };
}
