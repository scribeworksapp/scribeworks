import { createLiveConnection } from '@scribeworks/core';
import { createApi } from './api';
import { createFakeVocabularyStore } from '../core/vocabulary/fakeVocabularyStore';
import { createDecoder } from './decoder';
import { createDeviceDiscovery } from './deviceDiscovery';
import { createDeviceSources } from './deviceSources';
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
import { createWebhooks } from './webhooks';

// The app's services, one factory file each.
export function createServices(): Services {
  const session = createSession();
  const api = createApi(session);
  const uploadSettings = createUploadSettings();
  const transcriber = createTranscriber();
  const decoder = createDecoder();
  const power = createPower();
  const models = createModels();
  const transcribeStage = createTranscribeStage({ transcriber, decoder, models, power });
  const uploadStage = createUploadStage(api, uploadSettings);
  const pipeline = createPipeline({ stages: [transcribeStage, uploadStage] });
  return {
    repo: createRepo(),
    api,
    speakers: createSpeakers(session),
    pendingNames: createPendingNames(),
    webhooks: createWebhooks(session),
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
    transcribeStage,
    uploadStage,
    // TODO: the sqlite-backed vocabulary store replaces this in-memory fake.
    vocabularyStore: createFakeVocabularyStore(),
    // TODO: the real sync (fetch the phone view, save it when its stamp changed) replaces this no-op.
    syncVocabulary: async () => undefined,
    live: createLiveConnection,
  };
}
