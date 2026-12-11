import { ApiFailure } from '../upload/RecordingsApi';
import type { VoiceProfileApi } from './VoiceProfileApi';
import type {
  ChunkResult,
  ConsentResponse,
  PhoneVoiceProfile,
  VoiceProfilePage,
  VoiceTestResult,
} from './types';

export type VoiceCall = keyof VoiceProfileApi;

export interface FakeVoiceProfileApi extends VoiceProfileApi {
  pageResult: VoiceProfilePage;
  consentResult: ConsentResponse;
  chunkResult: ChunkResult;
  testResult: VoiceTestResult;
  phoneResult: PhoneVoiceProfile;
  // The `have` of each phoneProfile call, in order.
  phoneHaves: (string | null)[];
  // Makes the next call of that name fail like the app's HTTP client does: `<code> (<status>)`, or offline.
  failNext(call: VoiceCall, failure: { code: string; status?: number } | 'offline'): void;
}

const consent = {
  version: '1',
  title: 'Create your voice profile',
  paragraphs: ['A voice print is a biometric identifier.'],
  tickLabel: 'I agree to ScribeWorks making and keeping my voice print as described',
  signLabel: 'Type your full name to sign',
  agreeLabel: 'Sign and create my profile',
  policyUrl: null,
  lawUrl: 'https://docs.scribeworks.app/admin/voice-profiles-law/',
};

export function createFakeVoiceProfileApi(
  seed: Partial<Pick<FakeVoiceProfileApi, 'pageResult' | 'phoneResult'>> = {},
): FakeVoiceProfileApi {
  const failures = new Map<VoiceCall, { code: string; status?: number } | 'offline'>();

  function guard(call: VoiceCall) {
    const failure = failures.get(call);
    if (!failure) return;
    failures.delete(call);
    if (failure === 'offline') {
      throw new ApiFailure('offline', undefined, 'No connection to the server');
    }
    const status = failure.status ?? 400;
    throw new ApiFailure(
      status >= 500 ? 'server' : 'client',
      status,
      `${failure.code} (${status})`,
    );
  }

  const fake: FakeVoiceProfileApi = {
    pageResult: seed.pageResult ?? {
      state: 'none',
      offLabel: null,
      serverName: 'scribe.example.com',
      retentionLabel: "Deleted automatically if you don't sign in for 12 months.",
      deletedLabel: null,
      consent,
      passages: ['First passage.', 'Second passage.', 'Third passage.'],
      profile: null,
      remakeLabel: null,
      reconsentLabel: null,
      places: [],
    },
    consentResult: { consentId: '0b9a5c1e2d3f4a5b8c7d6e5f4a3b2c1d' },
    chunkResult: {
      step: 1,
      accepted: true,
      reason: null,
      reasonLabel: null,
      speechMs: 9400,
      totalSpeechMs: 9400,
      neededMs: 30000,
      minimumMs: 20000,
      ready: false,
    },
    testResult: { strength: 'strong', label: 'Strong match' },
    phoneResult: seed.phoneResult ?? {
      state: 'none',
      version: null,
      modelSha: null,
      dim: null,
      print: null,
      matchAt: null,
      marginAt: null,
    },
    phoneHaves: [],
    failNext: (call, failure) => {
      failures.set(call, failure);
    },
    page: async () => {
      guard('page');
      return structuredClone(fake.pageResult);
    },
    consent: async () => {
      guard('consent');
      return structuredClone(fake.consentResult);
    },
    chunk: async () => {
      guard('chunk');
      return structuredClone(fake.chunkResult);
    },
    create: async () => {
      guard('create');
      return structuredClone(fake.pageResult);
    },
    test: async () => {
      guard('test');
      return structuredClone(fake.testResult);
    },
    remove: async () => {
      guard('remove');
      return structuredClone(fake.pageResult);
    },
    phoneProfile: async (have) => {
      fake.phoneHaves.push(have);
      guard('phoneProfile');
      return structuredClone(fake.phoneResult);
    },
  };
  return fake;
}
