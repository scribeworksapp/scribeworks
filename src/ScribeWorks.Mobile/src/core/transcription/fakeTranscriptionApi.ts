import { ApiFailure, type ServerTranscriptionStatus } from '../upload/RecordingsApi';
import type { TranscriptionApi, TranscriptionOptions } from './TranscriptionApi';

export interface FakeTranscriptionApi extends TranscriptionApi {
  // What getOptions answers with; consent flips needsConsent on every model of that provider.
  options: TranscriptionOptions;
  // Every call that reached the fake, in order.
  consents: string[];
  transcribed: { serverId: string; model?: string }[];
  // What transcribeOnServer answers with.
  status: ServerTranscriptionStatus;
  // Makes every later call reject with this; null stops failing.
  failWith: ApiFailure | null;
}

// The golden's options (src/contracts/transcription/options.json).
export const fakeOptions: TranscriptionOptions = {
  shown: true,
  offLabel: null,
  serverHost: 'scribe.example.test',
  defaultRef: 'local/whisper-large-v3-turbo-int8',
  models: [
    {
      ref: 'local/whisper-large-v3-turbo-int8',
      name: 'Whisper large-v3-turbo · int8',
      where: 'server',
      providerName: null,
      providerHost: null,
      detailLabel: '99 languages · runs on this server',
      languages: ['en', 'th', 'de'],
      isDefault: true,
      needsConsent: false,
      policyUrl: null,
      passesOn: false,
    },
    {
      ref: 'cloud/6f1d3c52a8e44b0f9a7d2b6c1e5f4a30/openai/whisper-1',
      name: 'Whisper',
      where: 'cloud',
      providerName: 'OpenRouter',
      providerHost: 'openrouter.ai',
      detailLabel: 'Sent to OpenRouter · 99 languages',
      languages: ['en', 'th', 'de'],
      isDefault: false,
      needsConsent: true,
      policyUrl: 'https://openrouter.ai/privacy',
      passesOn: true,
    },
  ],
};

// The golden's off view (src/contracts/transcription/options-off.json): the phone shows no row.
export const fakeOptionsOff: TranscriptionOptions = {
  shown: false,
  offLabel: "Your admin hasn't turned on server transcription.",
  serverHost: 'scribe.example.test',
  defaultRef: null,
  models: [],
};

export const fakeQueuedStatus: ServerTranscriptionStatus = {
  state: 'queued',
  progressPct: null,
  queuePosition: 2,
  statusLabel: 'Waiting for the server · 2nd in line',
  errorLabel: null,
  modelLabel: 'Whisper large-v3-turbo · int8',
  whereLabel: null,
  modelNote: "Your server's default model is used because the one you picked is no longer offered.",
  canRetry: false,
};

// Answers like the server: a cloud model of a provider the person has not agreed to needs consent first, and with the
// admin switch off a transcribe request is a 409.
export function createFakeTranscriptionApi(
  seed: Partial<TranscriptionOptions> = {},
): FakeTranscriptionApi {
  const fake: FakeTranscriptionApi = {
    options: { ...fakeOptions, ...seed },
    consents: [],
    transcribed: [],
    status: fakeQueuedStatus,
    failWith: null,
    getOptions: async () => {
      if (fake.failWith) throw fake.failWith;
      return structuredClone(fake.options);
    },
    giveConsent: async (providerId) => {
      if (fake.failWith) throw fake.failWith;
      fake.consents.push(providerId);
      const dashed = providerId.replace(/-/g, '');
      fake.options = {
        ...fake.options,
        models: fake.options.models.map((model) =>
          model.ref.startsWith(`cloud/${dashed}/`) ? { ...model, needsConsent: false } : model,
        ),
      };
      return structuredClone(fake.options);
    },
    transcribeOnServer: async (serverId, model) => {
      if (fake.failWith) throw fake.failWith;
      fake.transcribed.push({ serverId, ...(model !== undefined ? { model } : {}) });
      if (!fake.options.shown)
        throw new ApiFailure('client', 409, 'server_transcription_off (409)');
      return { ...fake.status };
    },
  };
  return fake;
}
