import { describe, it } from 'vitest';
import { expectMatchesGolden } from '../test-support/goldenShape';
import type {
  AdminVoiceRequest,
  AdminVoiceView,
  ChunkResult,
  ConsentRequest,
  ConsentResponse,
  CreateProfileRequest,
  IsMeRequest,
  TestResult,
  VoiceProfilePage,
} from './voiceProfileTypes';

const folder = 'voice-profiles';
const read = (file: string) => `${folder}/${file}`;

const consent = {
  version: '1',
  title: 'Create your voice profile',
  paragraphs: ['Text'],
  tickLabel: 'I agree',
  signLabel: 'Type your full name to sign',
  agreeLabel: 'Sign and create my profile',
  policyUrl: null,
  lawUrl: 'https://docs.example.com/law/',
} satisfies VoiceProfilePage['consent'];

function page(state: VoiceProfilePage['state'], more: Partial<VoiceProfilePage>): VoiceProfilePage {
  return {
    state,
    offLabel: null,
    serverName: 'scribe.example.com',
    retentionLabel: 'Kept for a while.',
    deletedLabel: null,
    consent,
    passages: ['One', 'Two', 'Three'],
    profile: null,
    remakeLabel: null,
    reconsentLabel: null,
    places: [],
    ...more,
  };
}

const summary = {
  madeLabel: 'Made today',
  howLabel: 'Read a passage',
  expiresLabel: 'Deleted later',
  consentLabel: 'Signed',
};

const place = {
  kind: 'phone',
  name: 'Phone',
  current: false,
  stateLabel: 'Has it',
  holdsCopy: true,
  syncedLabel: 'Synced',
  detailLabel: '',
} satisfies VoiceProfilePage['places'][number];

describe('voice profile web types against the V2 goldens', () => {
  it('the page matches every state', () => {
    expectMatchesGolden(read('voice-profile-page-off.json'), page('off', { offLabel: 'Off' }));
    expectMatchesGolden(read('voice-profile-page-none.json'), page('none', {}));
    expectMatchesGolden(
      read('voice-profile-page-ready.json'),
      page('ready', { profile: summary, places: [place] }),
    );
    expectMatchesGolden(
      read('voice-profile-page-needs-remake.json'),
      page('needs_remake', { profile: summary, remakeLabel: 'Make it again', places: [place] }),
    );
    expectMatchesGolden(
      read('voice-profile-page-needs-consent.json'),
      page('needs_consent', { profile: summary, reconsentLabel: 'Sign again', places: [place] }),
    );
  });

  it('chunk reason codes match the seven S1 labels', () => {
    const reasons: ChunkResult['reason'][] = [
      'too_quiet',
      'too_loud',
      'too_noisy',
      'clipped',
      'another_voice',
      'too_short',
      'not_alike',
    ];
    for (const reason of reasons) {
      const chunk: ChunkResult = {
        step: 1,
        accepted: false,
        reason,
        reasonLabel: 'label',
        speechMs: 1,
        totalSpeechMs: 1,
        neededMs: 1,
        minimumMs: 1,
        ready: false,
      };
      expectMatchesGolden(read('chunk-result-rejected.json'), chunk);
    }
  });

  it('consent, chunk, create, test and is-me match', () => {
    const consentRequest: ConsentRequest = {
      version: '1',
      agreed: true,
      signedName: 'Name',
      locale: 'en-GB',
      client: 'web',
    };
    const consentResponse: ConsentResponse = { consentId: 'id' };
    const accepted: ChunkResult = {
      step: 1,
      accepted: true,
      reason: null,
      reasonLabel: null,
      speechMs: 1,
      totalSpeechMs: 1,
      neededMs: 1,
      minimumMs: 1,
      ready: false,
    };
    const rejected: ChunkResult = {
      ...accepted,
      accepted: false,
      reason: 'too_quiet',
      reasonLabel: 'Too quiet',
    };
    const create: CreateProfileRequest = { consentId: 'id' };
    const test: TestResult = { strength: 'ok', label: 'OK match' };
    const isMe: IsMeRequest = { isMe: true };
    expectMatchesGolden(read('consent-request.json'), consentRequest);
    expectMatchesGolden(read('consent-response.json'), consentResponse);
    expectMatchesGolden(read('chunk-result-accepted.json'), accepted);
    expectMatchesGolden(read('chunk-result-rejected.json'), rejected);
    expectMatchesGolden(read('create-request.json'), create);
    expectMatchesGolden(read('test-result.json'), test);
    expectMatchesGolden(read('is-me-request.json'), isMe);
  });

  it('the admin view and its requests match', () => {
    const view: AdminVoiceView = {
      enabled: false,
      unusedMonths: 12,
      policyUrl: null,
      checklist: ['One'],
      profilesLabel: 'None',
      turnedOnLabel: null,
      checklistLabel: null,
      keyStoreReady: true,
      keyStoreLabel: null,
      unreadableLabel: null,
      lawUrl: 'https://docs.example.com/law/',
    };
    const on: AdminVoiceRequest = {
      enabled: true,
      policyUrl: 'https://example.com/policy',
      checklist: true,
      unusedMonths: 12,
    };
    const off: AdminVoiceRequest = { enabled: false, confirm: 'DELETE' };
    expectMatchesGolden(read('admin-voice-view.json'), view);
    expectMatchesGolden(read('admin-voice-view-keys-missing.json'), {
      ...view,
      keyStoreReady: false,
      keyStoreLabel: 'Set it',
    });
    expectMatchesGolden(read('admin-voice-view-unreadable.json'), {
      ...view,
      unreadableLabel: 'Two can not be read',
    });
    expectMatchesGolden(read('admin-turn-on-request.json'), on);
    expectMatchesGolden(read('admin-turn-off-request.json'), off);
  });

  it('both errors match', () => {
    expectMatchesGolden(read('error-voice-profiles-off.json'), { error: 'voice_profiles_off' });
    expectMatchesGolden(read('error-voice-keys-missing.json'), { error: 'voice_keys_missing' });
  });
});
