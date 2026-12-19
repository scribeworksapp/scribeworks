import { ApiFailure } from '../upload/RecordingsApi';
import type { VoiceProfileApi } from './VoiceProfileApi';
import type {
  ChunkResult,
  ConsentResponse,
  PhoneVoiceProfile,
  VoiceProfilePage,
  VoiceTestResult,
} from './types';
import { sharedEveryone, sharedOwn, sharedPaused } from './sharedVoice.fixture';

export type VoiceCall = keyof VoiceProfileApi;

export interface FakeVoiceProfileApi extends VoiceProfileApi {
  pageResult: VoiceProfilePage;
  consentResult: ConsentResponse;
  chunkResult: ChunkResult;
  testResult: VoiceTestResult;
  phoneResult: PhoneVoiceProfile;
  // The `have` of each phoneProfile call, in order.
  phoneHaves: (string | null)[];
  // The `removeNames` of each remove and ownOnly call, in order.
  removeNames: boolean[];
  // Turns shared matching on or off on the server, the way the admin would: a person who signed is shown as paused
  // while it is off and as everyone again when it is on, and someone who hasn't signed sees no choice while it is off.
  switchShared(on: boolean): void;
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
      shared: null,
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
    removeNames: [],
    switchShared: (on) => {
      const shared = fake.pageResult.shared;
      if (on) {
        fake.pageResult.shared =
          shared === null
            ? fake.pageResult.state === 'ready'
              ? structuredClone(sharedOwn)
              : null
            : shared.state === 'paused'
              ? { ...shared, state: 'everyone', noticeLabel: null }
              : shared;
      } else if (shared?.state === 'everyone') {
        fake.pageResult.shared = {
          ...shared,
          state: 'paused',
          noticeLabel: sharedPaused.noticeLabel,
        };
      } else if (shared?.state === 'own') {
        fake.pageResult.shared = null;
      }
    },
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
    remove: async (removeNames = false) => {
      guard('remove');
      fake.removeNames.push(removeNames);
      return structuredClone(fake.pageResult);
    },
    signShared: async (request) => {
      guard('signShared');
      const refuse = (code: string, status: number) => {
        throw new ApiFailure('client', status, `${code} (${status})`);
      };
      if (!request.agreed || !request.livesOutside || request.signedName.trim() === '') {
        refuse('consent_incomplete', 400);
      }
      if (request.version !== sharedOwn.consent.version) refuse('consent_outdated', 400);
      if (fake.pageResult.state !== 'ready') refuse('no_profile', 409);
      const shared = fake.pageResult.shared;
      if (shared === null) refuse('shared_matching_off', 409);
      else if (shared.state !== 'paused') {
        fake.pageResult.shared = {
          ...shared,
          state: 'everyone',
          noticeLabel: null,
          everyoneLabel: sharedEveryone.everyoneLabel,
        };
      }
      return structuredClone(fake.pageResult);
    },
    ownOnly: async (removeNames) => {
      guard('ownOnly');
      fake.removeNames.push(removeNames);
      if (fake.pageResult.state !== 'ready') {
        throw new ApiFailure('client', 409, 'no_profile (409)');
      }
      const shared = fake.pageResult.shared;
      if (shared !== null) {
        const named = removeNames ? null : shared.named;
        fake.pageResult.shared =
          shared.state === 'paused'
            ? null
            : { ...structuredClone(sharedOwn), consent: shared.consent, named };
      }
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
