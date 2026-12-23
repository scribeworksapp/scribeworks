import { createFakeLiveConnection } from '@scribeworks/core/testing';
import { createFakeAudioDecoder } from '../core/audio/fakeAudioDecoder';
import { createFakeHeadStartSettings } from '../core/headStart/fakeHeadStartSettings';
import { createFakeHeadStartRunner } from '../core/headStart/fakeHeadStarts';
import { createFakeHapticsSettings } from '../core/haptics/fakeHapticsSettings';
import { createFakeLockCardPresenter } from '../core/lockedSync/fakeLockCardPresenter';
import { createFakeLockedSync } from '../core/lockedSync/fakeLockedSync';
import { createFakeLockedSyncSettings } from '../core/lockedSync/fakeLockedSyncSettings';
import { createFakeThermal } from '../core/transcribe/fakeThermal';
import { createMobileDataOnce } from '../core/upload/MobileDataOnce';
import { createFakeNearbyDevicesStore } from '../core/devices/fakeNearbyDevicesStore';
import { createFakePipeline } from '../core/pipeline/fakePipeline';
import {
  createFakeDiarizeStage,
  createFakeTranscribeStage,
  createFakeUploadStage,
} from '../core/pipeline/fakeStages';
import { createFakeCardPermission } from '../core/recorder/fakeCardPermission';
import { createFakeLockStartSetup } from '../core/recorder/fakeLockStartSetup';
import { createFakeMicSource } from '../core/recorder/fakeMicSource';
import { createFakeRecordingsRepo } from '../core/recordings/fakeRecordingsRepo';
import { createFakePermissions } from '../core/permissions/fakePermissions';
import { createFakeSessionStore } from '../core/session/fakeSessionStore';
import { createFakeSetupStore } from '../core/setup/fakeSetupStore';
import {
  createFakeDeviceDiscovery,
  createFakeDeviceSources,
} from '../core/sources/fakeDeviceSources';
import { createFakeSources } from '../core/sources/fakeSources';
import { createMemoryWindowStore } from '../core/speakers/memoryWindowStore';
import { createFakeSpeakerRetry } from '../core/speakers/fakeSpeakerRetry';
import { createFakeSpeakerRerun } from '../core/speakers/fakeSpeakerRerun';
import { createFakeSpeakerSettings } from '../core/speakers/fakeSpeakerSettings';
import { createFakePendingNames } from '../core/speakers/fakePendingNames';
import { createFakeSpeakersApi } from '../core/speakers/fakeSpeakersApi';
import {
  createFakeModelStore,
  createFakePowerPolicy,
  createFakeTranscriber,
} from '../core/transcribe/fakeTranscribe';
import { createFakeVoicePrintStore } from '../core/voice/fakeVoicePrintStore';
import { createFakeVoiceProfileApi } from '../core/voice/fakeVoiceProfileApi';
import { createFakeVocabularyStore } from '../core/vocabulary/fakeVocabularyStore';
import { createFakeRecordingsApi, createFakeUploadSettings } from '../core/upload/fakeUpload';
import { createFakeAccountApi } from '../core/account/fakeAccountApi';
import { createFakeAgentsApi } from '../agents/fakeAgentsApi';
import { createFakeImproveTranscription } from '../core/account/fakeImproveTranscription';
import { createFakeAdminSetupApi } from '../core/admin/fakeAdminSetupApi';
import { createFakeAiApi } from '../core/ai/fakeAiApi';
import { createFakeWebhooksApi } from '../core/webhooks/fakeWebhooksApi';
import { createFakeAuthHeaderSource } from '../auth/fakeAuthHeaderSource';
import { createFakeEntraSignIn } from '../signIn/entra/fakeEntraSignIn';
import { createFakeEntraTokenStore } from '../signIn/entra/fakeEntraTokenStore';
import { createFakeServerTranscriptionSettings } from '../core/transcription/fakeServerTranscriptionSettings';
import {
  createFakeTranscriptionApi,
  fakeOptionsOff,
} from '../core/transcription/fakeTranscriptionApi';
import { createTranscriptionOptionsStore } from '../core/transcription/TranscriptionOptionsStore';
import { createServerStage } from '../serverTranscription/serverStage';
import type { Services } from './Services';

// A set built straight from the core fakes (never from the service factories), for a screen rendered without the root
// layout, so a screen spec keeps working when the factories become real.
export function createCoreFakeServices(): Services {
  const session = createFakeSessionStore();
  const authHeaders = createFakeAuthHeaderSource(session);
  const repo = createFakeRecordingsRepo();
  const api = createFakeRecordingsApi();
  const uploadSettings = createFakeUploadSettings();
  // Off, as on a server whose admin has not turned it on: a test or picture about something else shows no server row.
  const transcriptionApi = createFakeTranscriptionApi(fakeOptionsOff);
  return {
    repo,
    api,
    speakers: createFakeSpeakersApi(),
    pendingNames: createFakePendingNames(),
    webhooks: createFakeWebhooksApi(),
    improveTranscription: createFakeImproveTranscription(),
    transcriptionApi,
    serverTranscriptionSettings: createFakeServerTranscriptionSettings(),
    transcriptionOptions: createTranscriptionOptionsStore(transcriptionApi, session),
    agents: createFakeAgentsApi(),
    account: createFakeAccountApi(session, authHeaders),
    ai: createFakeAiApi(),
    adminSetup: createFakeAdminSetupApi(),
    session,
    entraSignIn: createFakeEntraSignIn(),
    entraTokens: createFakeEntraTokenStore({ refreshToken: null, access: null }),
    authHeaders,
    transcriber: createFakeTranscriber(),
    decoder: createFakeAudioDecoder(),
    power: createFakePowerPolicy(),
    models: createFakeModelStore(),
    uploadSettings,
    hapticsSettings: createFakeHapticsSettings(),
    nearbyDevices: createFakeNearbyDevicesStore(),
    deviceSources: createFakeDeviceSources(),
    deviceDiscovery: createFakeDeviceDiscovery(),
    sources: createFakeSources(),
    pipeline: createFakePipeline(),
    setup: createFakeSetupStore(),
    permissions: createFakePermissions(),
    mic: createFakeMicSource(),
    cardPermission: createFakeCardPermission(),
    lockStart: createFakeLockStartSetup(),
    transcribeStage: createFakeTranscribeStage(),
    uploadStage: createFakeUploadStage(),
    serverStage: createServerStage({
      repo,
      recordingsApi: api,
      now: () => Date.now(),
    }),
    diarizeStage: createFakeDiarizeStage(),
    speakerModels: createFakeModelStore(),
    speakerSettings: createFakeSpeakerSettings(),
    speakerWindows: createMemoryWindowStore(),
    speakerRerun: createFakeSpeakerRerun(),
    speakerRetry: createFakeSpeakerRetry(),
    vocabularyStore: createFakeVocabularyStore(),
    syncVocabulary: async () => undefined,
    voiceProfile: createFakeVoiceProfileApi(),
    voicePrints: createFakeVoicePrintStore(),
    syncVoicePrint: async () => undefined,
    lockedSync: createFakeLockedSync(),
    lockedSyncSettings: createFakeLockedSyncSettings(),
    headStartSettings: createFakeHeadStartSettings(),
    headStarts: createFakeHeadStartRunner(),
    thermal: createFakeThermal(),
    mobileDataOnce: createMobileDataOnce(),
    lockCardPresenter: createFakeLockCardPresenter(),
    live: () => createFakeLiveConnection(),
  };
}
