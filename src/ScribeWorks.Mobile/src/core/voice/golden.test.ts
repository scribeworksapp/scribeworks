import { describe, expect, it } from 'vitest';
import { golden, shapeDiff } from '../../upload/goldenShape';
import { createFakeVoiceProfileApi } from './fakeVoiceProfileApi';
import { sharedEveryone, sharedOwn, sharedPaused } from './sharedVoice.fixture';
import type { ChunkResult, PhoneVoiceProfile, VoiceProfilePage } from './types';

// The fakes start empty (no profile, no places, no print) and the shape check skips null fields and empty lists, so each
// state is seeded in full: nested keys are only compared when there is something to compare. A nullable field stays null
// unless the state guarantees a value.
const none: VoiceProfilePage = {
  state: 'none',
  offLabel: null,
  serverName: 'scribe.example.com',
  retentionLabel: "Deleted automatically if you don't sign in for 12 months.",
  deletedLabel: null,
  consent: {
    version: '1',
    title: 'Create your voice profile',
    paragraphs: ['A voice print is a biometric identifier.'],
    tickLabel: 'I agree to ScribeWorks making and keeping my voice print as described',
    signLabel: 'Type your full name to sign',
    agreeLabel: 'Sign and create my profile',
    policyUrl: null,
    lawUrl: 'https://docs.scribeworks.app/admin/voice-profiles-law/',
  },
  passages: ['First passage.', 'Second passage.', 'Third passage.'],
  profile: null,
  remakeLabel: null,
  reconsentLabel: null,
  places: [],
  shared: null,
};

const ready: VoiceProfilePage = {
  ...none,
  state: 'ready',
  profile: {
    madeLabel: 'Made 6 Dec 2026',
    howLabel: 'Read a passage · 30 s of speech',
    expiresLabel:
      "Deleted on 6 Dec 2027 if you don't sign in before then · Voice profiles and the law",
    consentLabel: 'Signed by Lena Fischer on 6 Dec 2026',
  },
  places: [
    {
      kind: 'server',
      name: 'This server',
      current: false,
      stateLabel: 'Has it',
      holdsCopy: true,
      syncedLabel: null,
      detailLabel: '',
    },
    {
      kind: 'phone',
      name: 'Pixel 9',
      current: true,
      stateLabel: 'Has it',
      holdsCopy: true,
      syncedLabel: 'Synced 2 min ago',
      detailLabel: '',
    },
  ],
};

const pages: [string, VoiceProfilePage][] = [
  ['voice-profile-page-off.json', { ...none, state: 'off', offLabel: 'Off on this server.' }],
  ['voice-profile-page-none.json', none],
  ['voice-profile-page-ready.json', ready],
  [
    'voice-profile-page-needs-remake.json',
    {
      ...ready,
      state: 'needs_remake',
      remakeLabel: 'Make it again.',
      places: [
        ready.places[0],
        {
          kind: 'phone',
          name: 'Pixel 9',
          current: true,
          stateLabel: 'Removes it at next sync',
          holdsCopy: true,
          syncedLabel: 'Synced 1 h ago',
          detailLabel: '',
        },
      ],
    },
  ],
  ['voice-profile-page-none-shared.json', { ...none, shared: sharedOwn }],
  ['voice-profile-page-ready-shared-own.json', { ...ready, shared: sharedOwn }],
  ['voice-profile-page-ready-shared-everyone.json', { ...ready, shared: sharedEveryone }],
  ['voice-profile-page-ready-shared-paused.json', { ...ready, shared: sharedPaused }],
  [
    'voice-profile-page-needs-consent.json',
    {
      ...ready,
      state: 'needs_consent',
      reconsentLabel: 'Sign again.',
      places: [
        {
          kind: 'server',
          name: 'This server',
          current: false,
          stateLabel: 'Has it',
          holdsCopy: true,
          syncedLabel: null,
          detailLabel: 'not used until you sign',
        },
        {
          kind: 'phone',
          name: 'Pixel 9',
          current: true,
          stateLabel: 'Removes it at next sync',
          holdsCopy: true,
          syncedLabel: 'Synced 2 days ago',
          detailLabel: '',
        },
      ],
    },
  ],
];

const readyPhone: PhoneVoiceProfile = {
  state: 'ready',
  version: '9b2f4c6e8a1d4f3b9c7e5a3d1f0b2c4e',
  modelSha: '53cab20b',
  dim: 192,
  // A short fake base64 string, never a real print.
  print: 'AACAPwAAAEA=',
  matchAt: 0.5,
  marginAt: 0.1,
};
const nonePhone: PhoneVoiceProfile = {
  state: 'none',
  version: null,
  modelSha: null,
  dim: null,
  print: null,
  matchAt: null,
  marginAt: null,
};

describe('the fake voice profile API against the V2 goldens', () => {
  it('the fake API matches every V2 phone-facing golden', async () => {
    const api = createFakeVoiceProfileApi({ pageResult: ready, phoneResult: readyPhone });
    const diffs: string[] = [];
    const check = (name: string, actual: unknown) =>
      diffs.push(...shapeDiff(actual, golden(`voice-profiles/${name}`)).map((d) => `${name} ${d}`));

    for (const [name, page] of pages) {
      api.pageResult = page;
      check(name, await api.page());
    }
    api.pageResult = ready;
    check('voice-profile-page-ready.json', await api.create('c1'));
    check('voice-profile-page-none.json', await api.remove());

    check(
      'consent-response.json',
      await api.consent({
        version: '1',
        agreed: true,
        signedName: 'Lena Fischer',
        locale: 'en-GB',
        client: 'Pixel 9',
      }),
    );
    api.chunkResult = { ...api.chunkResult, accepted: true, reason: null, reasonLabel: null };
    check('chunk-result-accepted.json', await api.chunk('c1', 1, 'file:///a.m4a', 'audio/mp4'));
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
      api.chunkResult = {
        step: 2,
        accepted: false,
        reason,
        reasonLabel: 'label',
        speechMs: 3100,
        totalSpeechMs: 9400,
        neededMs: 30000,
        minimumMs: 20000,
        ready: false,
      };
      check('chunk-result-rejected.json', await api.chunk('c1', 2, 'file:///a.m4a', 'audio/mp4'));
    }
    api.chunkResult = {
      step: 2,
      accepted: false,
      reason: 'too_quiet',
      reasonLabel: 'Too quiet — move closer',
      speechMs: 3100,
      totalSpeechMs: 9400,
      neededMs: 30000,
      minimumMs: 20000,
      ready: false,
    };
    check('chunk-result-rejected.json', await api.chunk('c1', 2, 'file:///a.m4a', 'audio/mp4'));
    check('test-result.json', await api.test('file:///a.m4a', 'audio/mp4'));

    check('phone-voice-profile-ready.json', await api.phoneProfile(null));
    for (const [name, phone] of [
      ['phone-voice-profile-none.json', nonePhone],
      ['phone-voice-profile-off.json', { ...nonePhone, state: 'off' as const }],
    ] as const) {
      api.phoneResult = phone;
      check(name, await api.phoneProfile(null));
    }

    expect(diffs).toEqual([]);
  });

  it('the shared samples are the shared parts of the goldens', () => {
    const shared = (file: string) =>
      (golden(`voice-profiles/${file}`) as { shared: unknown }).shared;
    expect(sharedOwn).toEqual(shared('voice-profile-page-ready-shared-own.json'));
    expect(sharedOwn).toEqual(shared('voice-profile-page-none-shared.json'));
    expect(sharedEveryone).toEqual(shared('voice-profile-page-ready-shared-everyone.json'));
    expect(sharedPaused).toEqual(shared('voice-profile-page-ready-shared-paused.json'));
  });

  it('the shared requests match their goldens', () => {
    const sign = {
      version: 'shared-1',
      agreed: true,
      livesOutside: true,
      signedName: 'N',
      locale: 'en-GB',
      client: 'Pixel 9',
    };
    expect(shapeDiff(sign, golden('voice-profiles/shared-consent-request.json'))).toEqual([]);
    const both = {
      version: '1',
      agreed: true,
      signedName: 'N',
      locale: 'en-GB',
      client: 'Pixel 9',
      shared: { version: 'shared-1', agreed: true, livesOutside: true },
    };
    expect(shapeDiff(both, golden('voice-profiles/consent-request-shared.json'))).toEqual([]);
  });

  it('the seeded fixtures really have the nested fields the shape check compares', () => {
    expect(ready.profile).not.toBeNull();
    expect(ready.places.length).toBeGreaterThan(0);
    expect(readyPhone.print).not.toBeNull();
  });
});
