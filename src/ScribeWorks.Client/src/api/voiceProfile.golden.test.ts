import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { expectMatchesGolden } from '../test-support/goldenShape';
import {
  adminSharedOff,
  adminSharedOn,
  sharedEveryone,
  sharedNeedsConsent,
  sharedOwn,
  sharedPaused,
} from '../test-support/sharedVoiceFixtures';
import type {
  AdminSharedRequest,
  AdminVoiceRequest,
  AdminVoiceView,
  ChunkResult,
  ConsentRequest,
  ConsentResponse,
  CreateProfileRequest,
  IsMeRequest,
  OwnOnlyRequest,
  SharedConsentRequest,
  TestResult,
  VoiceProfilePage,
} from './voiceProfileTypes';

const folder = 'voice-profiles';
const goldenJson = (file: string): Record<string, unknown> =>
  JSON.parse(readFileSync(join(process.cwd(), '../contracts', folder, file), 'utf8')) as Record<
    string,
    unknown
  >;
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
    shared: null,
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
      shared: null,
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

  it('the page carries the shared choice in each state, and the samples are the goldens', () => {
    const shared = [
      ['voice-profile-page-ready-shared-own.json', sharedOwn],
      ['voice-profile-page-ready-shared-everyone.json', sharedEveryone],
      ['voice-profile-page-ready-shared-paused.json', sharedPaused],
    ] as const;
    for (const [file, view] of shared) {
      const golden = goldenJson(file) as unknown as VoiceProfilePage;
      expectMatchesGolden(read(file), { ...page('ready', {}), shared: view });
      expect(golden.shared).toEqual(view);
    }
    expect(sharedEveryone.named?.recordings.length).toBeGreaterThan(0);
    expect(sharedNeedsConsent.state).toBe('needs_consent');
    expect(sharedNeedsConsent.consent).toEqual(sharedOwn.consent);
    const none = goldenJson('voice-profile-page-none-shared.json') as unknown as VoiceProfilePage;
    expect(none.shared).toEqual(sharedOwn);
  });

  it('an older server page has no shared choice', () => {
    for (const file of ['voice-profile-page-ready.json', 'voice-profile-page-needs-consent.json']) {
      expect(goldenJson(file).shared ?? null).toBeNull();
    }
  });

  it('the shared requests match', () => {
    const sign: SharedConsentRequest = {
      version: 'shared-1',
      agreed: true,
      livesOutside: true,
      signedName: 'Name',
      locale: 'en-GB',
      client: 'web',
    };
    const ownOnly: OwnOnlyRequest = { removeNames: true };
    const withConsent: ConsentRequest = {
      version: '1',
      agreed: true,
      signedName: 'Name',
      locale: 'en-GB',
      client: 'web',
      shared: { version: 'shared-1', agreed: true, livesOutside: true },
    };
    expectMatchesGolden(read('shared-consent-request.json'), sign);
    expectMatchesGolden(read('own-only-request.json'), ownOnly);
    expectMatchesGolden(read('consent-request-shared.json'), withConsent);
  });

  it('the admin shared card and its requests match', () => {
    const on: AdminSharedRequest = { enabled: true, places: ['Place'], checklist: true };
    const off: AdminSharedRequest = { enabled: false };
    const places: AdminSharedRequest = { places: ['Place'] };
    expect(
      (goldenJson('admin-voice-view-shared-on.json') as unknown as AdminVoiceView).shared,
    ).toEqual(adminSharedOn);
    expect(
      (goldenJson('admin-voice-view-shared-off.json') as unknown as AdminVoiceView).shared,
    ).toEqual(adminSharedOff);
    expectMatchesGolden(read('admin-shared-turn-on-request.json'), on);
    expectMatchesGolden(read('admin-shared-turn-off-request.json'), off);
    expectMatchesGolden(read('admin-shared-places-request.json'), places);
    expectMatchesGolden(read('error-places-required.json'), { error: 'places_required' });
    expectMatchesGolden(read('error-shared-matching-off.json'), { error: 'shared_matching_off' });
  });
});
