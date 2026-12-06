import { createLiveConnection } from '@scribeworks/core';
import { createApi } from './api';
import { createDecoder } from './decoder';
import { createDeviceDiscovery } from './deviceDiscovery';
import { createDeviceSources } from './deviceSources';
import { createCardPermission } from './cardPermission';
import { createMic } from './mic';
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
  const transcribeStage = createTranscribeStage({ transcriber, decoder, models, power });
  const uploadStage = createUploadStage(api, uploadSettings);
  const pipeline = createPipeline({ stages: [transcribeStage, uploadStage] });
  const repo = createRepo();
  return {
    repo,
    api,
    speakers: createSpeakers(session),
    pendingNames: createPendingNames(),
    webhooks: createWebhooks(session),
    agents: createAgents(session),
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
    cardPermission: createCardPermission(),
    transcribeStage,
    uploadStage,
    vocabularyStore,
    syncVocabulary: createVocabularySync(session, api, vocabularyStore),
    live: createLiveConnection,
  };
}
