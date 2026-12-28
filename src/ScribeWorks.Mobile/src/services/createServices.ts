import * as Device from 'expo-device';
import * as SecureStore from 'expo-secure-store';
import { createLiveConnection } from '@scribeworks/core';
import { lockCardNative } from '../../modules/lock-card';
import { createEngineTurn, turnedDiarizer, turnedTranscriber } from '../core/headStart/engineTurn';
import { createFileHeadStartStore } from '../headStart/fileHeadStartStore';
import { createExpoHeadStartFiles } from '../headStart/expoHeadStartFiles';
import { createAuthHeaderSource } from '../auth/createAuthHeaderSource';
import { createEntraSignIn } from '../signIn/entra/expoEntraSignIn';
import { createSecureEntraTokenStore } from '../signIn/entra/secureEntraTokenStore';
import { createAdminSetup } from './adminSetup';
import { createAi } from './ai';
import { createApi } from './api';
import { createHapticsSettings } from './hapticsSettings';
import { createHeadStartRules } from './headStartRules';
import { createHeadStarts } from './headStarts';
import { createHeadStartSettings } from './headStartSettings';
import { createLiveJobs } from './liveJobs';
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
import { createPermissions } from './permissions';
import { createPipeline } from './pipeline';
import { createPower } from './power';
import { createRepo } from './repo';
import type { Services } from './Services';
import { createSession, sessionSecureOptions } from './session';
import { createSetup } from './setup';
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
import { appVersion, versionWithBuild } from '../settings/summaries/about';
import { createVoicePrintSync } from './voicePrintSync';
import { createVoiceProfileApi } from './voiceProfileApi';
import { createImproveTranscription } from './improveTranscription';
import { createTranscriptionApi } from './transcriptionApi';
import { createServerTranscriptionSettings } from './serverTranscriptionSettings';
import { createTranscriptionOptions } from './transcriptionOptions';
import {
  onServerChoice,
  serverWillTranscribe,
  withTranscribeOnStamp,
} from '../serverTranscription/withTranscribeOnStamp';
import { createServerStage } from '../serverTranscription/serverStage';
import { createAccount } from './account';
import { createWebhooks } from './webhooks';
import { createFileWindowStore } from '../speakers/fileWindowStore';
import { createExpoWindowFiles } from '../speakers/expoWindowFiles';

// The app's services, one factory file each.
export function createServices(): Services {
  const session = createSession();
  const entraTokens = createSecureEntraTokenStore(SecureStore, sessionSecureOptions);
  const entraSignIn = createEntraSignIn(Date.now);
  const authHeaders = createAuthHeaderSource(
    session,
    entraTokens,
    entraSignIn,
    Date.now,
    appVersion().version,
  );
  const api = createApi(session, authHeaders);
  const uploadSettings = createUploadSettings();
  const vocabularyStore = createVocabularyStore();
  const decoder = createDecoder();
  const power = createPower();
  const models = createModels();
  const thermal = createThermal();
  const mobileDataOnce = createMobileDataOnce();
  const speakerWindows = createFileWindowStore(createExpoWindowFiles());
  const speakerModels = createSpeakerModels();
  const speakerSettings = createSpeakerSettings();
  const transcriptionApi = createTranscriptionApi(session, authHeaders);
  const serverTranscriptionSettings = createServerTranscriptionSettings();
  const transcriptionOptions = createTranscriptionOptions(transcriptionApi, session);
  const stampDeps = { settings: serverTranscriptionSettings, options: transcriptionOptions };
  const repo = withTranscribeOnStamp(createRepo(), stampDeps);
  const lockedSyncSettings = createLockedSyncSettings();
  const headStartSettings = createHeadStartSettings();
  const lockCard = lockCardNative();
  // One engine job at a time: the stages and Try again hold the turn as 'pipeline', the head start's jobs as 'live'.
  const engineTurn = createEngineTurn();
  const transcriber = turnedTranscriber(createTranscriber(vocabularyStore), engineTurn, 'pipeline');
  const speakerEngine = createSpeakerEngine();
  const headStarts = createHeadStarts({
    lockCard,
    repo,
    rules: createHeadStartRules({
      lockCard,
      settings: headStartSettings,
      lockedSyncSettings,
      models,
      power,
      thermal,
      ramBytes: Device.totalMemory ?? null,
      serverWillTranscribe: () => serverWillTranscribe(stampDeps),
      onServerChoice: (listener) => onServerChoice(stampDeps, listener),
    }),
    jobs: createLiveJobs({
      speakerEngine,
      turn: engineTurn,
      models,
      speakerModels,
      vocabularyStore,
    }),
    store: createFileHeadStartStore(createExpoHeadStartFiles()),
    models,
    speakerModels,
    speakerSettings,
    languages: () => mic.languages(),
  });
  const transcribeStage = createTranscribeStage({
    transcriber,
    decoder,
    models,
    power,
    thermal,
    headStarts,
    windows: speakerWindows,
    device: {
      // Left out when the build does not say, rather than sending "unknown".
      ...(appVersion().version !== 'unknown' ? { appVersion: versionWithBuild() } : {}),
      ...(Device.osName || Device.osVersion
        ? { osVersion: [Device.osName, Device.osVersion].filter(Boolean).join(' ') }
        : {}),
    },
  });
  const voicePrints = createVoicePrintStore();
  const voiceProfile = createVoiceProfileApi(session, authHeaders);
  const diarizeDeps = {
    repo,
    decoder,
    engine: {
      ...speakerEngine,
      diarizer: turnedDiarizer(speakerEngine.diarizer, engineTurn, 'pipeline'),
    },
    windows: speakerWindows,
    speakerModels,
    speakerSettings,
    power,
    thermal,
    voicePrints,
    headStarts,
  };
  const diarizeStage = createDiarizeStage(diarizeDeps);
  const uploadStage = createUploadStage(api, uploadSettings, speakerWindows, mobileDataOnce);
  const serverStage = createServerStage({
    repo,
    recordingsApi: api,
    now: Date.now,
  });
  const pipeline = createPipeline({
    stages: [diarizeStage, transcribeStage, uploadStage, serverStage],
  });
  const cardPermission = createCardPermission();
  const mic = createMic(repo, pipeline, models, headStarts);
  const speakers = createSpeakers(session, authHeaders);
  return {
    repo,
    api,
    speakers,
    pendingNames: createPendingNames(),
    webhooks: createWebhooks(session, authHeaders),
    improveTranscription: createImproveTranscription(session, authHeaders),
    transcriptionApi,
    serverTranscriptionSettings,
    transcriptionOptions,
    agents: createAgents(session, authHeaders),
    account: createAccount(session, authHeaders),
    ai: createAi(session, authHeaders),
    adminSetup: createAdminSetup(session, authHeaders),
    session,
    entraSignIn,
    entraTokens,
    authHeaders,
    transcriber,
    decoder,
    power,
    models,
    uploadSettings,
    hapticsSettings: createHapticsSettings(),
    nearbyDevices: createNearbyDevices(),
    deviceSources: createDeviceSources(pipeline, repo),
    deviceDiscovery: createDeviceDiscovery(),
    sources: createSources(),
    pipeline,
    setup: createSetup(session),
    permissions: createPermissions(cardPermission),
    mic,
    cardPermission,
    lockStart: createLockStart(cardPermission),
    transcribeStage,
    uploadStage,
    serverStage,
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
    lockedSyncSettings,
    headStartSettings,
    headStarts,
    thermal,
    mobileDataOnce,
    lockCardPresenter: createLockCardPresenter(),
    live: createLiveConnection,
  };
}
