import { createApi } from './api';
import { createDecoder } from './decoder';
import { createDeviceDiscovery } from './deviceDiscovery';
import { createDeviceSources } from './deviceSources';
import { createModels } from './models';
import { createNearbyDevices } from './nearbyDevices';
import { createPipeline } from './pipeline';
import { createPower } from './power';
import { createRepo } from './repo';
import type { Services } from './Services';
import { createSession } from './session';
import { createSources } from './sources';
import { createTranscribeStage } from './transcribeStage';
import { createTranscriber } from './transcriber';
import { createUploadSettings } from './uploadSettings';
import { createUploadStage } from './uploadStage';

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
  return {
    repo: createRepo(),
    api,
    session,
    transcriber,
    decoder,
    power,
    models,
    uploadSettings,
    nearbyDevices: createNearbyDevices(),
    deviceSources: createDeviceSources(),
    deviceDiscovery: createDeviceDiscovery(),
    sources: createSources(),
    pipeline: createPipeline({ stages: [transcribeStage, uploadStage] }),
    transcribeStage,
    uploadStage,
  };
}
