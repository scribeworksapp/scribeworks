// SCR-1027 / SCR-14 parity slot (voice profile): this file's screen names and scenarios, spread into screenNames.ts and
// scenarios.ts. Compare with design/scr-14-voice-profile/png/ (p1 to p5, states), design/scr-1027-voice-profile/png/ (p1, p5,
// states), design/scr-1133-phone-density/png/ (p14, p14b) and the SCR-861 P3 frame (light and dark).
// screens.spec.ts imports this file in plain Node, so the app's modules load from the seeds, never at the top level.
import { createElement } from 'react';
import type { Services } from '../../src/services/Services';
import type { ChunkReason, VoiceProfilePage } from '../../src/core/voice/types';
import type { FakeVoiceProfileApi } from '../../src/core/voice/fakeVoiceProfileApi';
import { harness } from '../harnessState';
import type { Scenario } from '../scenarios';
import { scenarios as speakersScenarios } from '../scr861/speakers';

export const names = [
  'scr14-p2-consent-sheet',
  'scr14-p3-read-part-2',
  'scr14-p3-part-not-kept',
  'scr14-p4-ready-test-it',
  'scr14-p5-voice-profile-made',
  'scr14-s2-off',
  'scr14-s3-make-again',
  'scr14-s7-sign-again',
  'scr14-p3-phone-speakers-you',
  'scr1027-s1-too-quiet',
  'scr1027-s1-too-loud',
  'scr1027-s1-too-noisy',
  'scr1027-s1-distorted',
  'scr1027-s1-another-voice',
  'scr1027-s1-too-little-speech',
  'scr1027-s1-not-alike',
  'scr1027-s2-switched-off',
  'scr1027-s8-make-again',
  'scr1027-s9-on',
  'scr1027-s9-not-set-up',
  'scr1027-s9-off',
  'scr1027-s9-sign-again',
  'scr1027-s9-make-it-again',
] as const;

type GoldenName = 'none' | 'ready' | 'off' | 'needs-remake' | 'needs-consent';

const frame = (ms = 100) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(find: () => HTMLElement | null): Promise<HTMLElement> {
  for (let i = 0; i < 60; i++) {
    const found = find();
    if (found) return found;
    await frame(50);
  }
  throw new Error('the harness never reached the element it waits for');
}

const byTestId = (id: string) => () => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const byLabel = (label: string) => () =>
  document.querySelector<HTMLElement>(`[aria-label="${label}"]`);

async function press(find: () => HTMLElement | null): Promise<void> {
  (await until(find)).click();
  await frame();
}

async function golden(name: GoldenName): Promise<VoiceProfilePage> {
  const files = {
    none: () => import('../../../contracts/voice-profiles/voice-profile-page-none.json'),
    ready: () => import('../../../contracts/voice-profiles/voice-profile-page-ready.json'),
    off: () => import('../../../contracts/voice-profiles/voice-profile-page-off.json'),
    'needs-remake': () =>
      import('../../../contracts/voice-profiles/voice-profile-page-needs-remake.json'),
    'needs-consent': () =>
      import('../../../contracts/voice-profiles/voice-profile-page-needs-consent.json'),
  };
  return (await files[name]()).default as VoiceProfilePage;
}

async function signedIn(): Promise<Partial<Services>> {
  const { createFakeSessionStore } = await import('../../src/core/session/fakeSessionStore');
  return {
    session: createFakeSessionStore({
      serverUrl: 'https://scribe.example.com',
      secret: 'swd_harness',
      deviceId: 'd1',
      me: {
        signedIn: true,
        name: 'Lena Fischer',
        email: 'lena@example.com',
        photoUrl: null,
        state: 'approved',
        isAdmin: false,
      },
    }),
  };
}

// The voice profile API and print store as fakes, with the page of a V2 golden.
export async function seedPage(name: GoldenName) {
  const { createFakeVoiceProfileApi } = await import('../../src/core/voice/fakeVoiceProfileApi');
  const { createFakeVoicePrintStore } = await import('../../src/core/voice/fakeVoicePrintStore');
  const voiceProfile = createFakeVoiceProfileApi({ pageResult: await golden(name) });
  return { ...(await signedIn()), voiceProfile, voicePrints: createFakeVoicePrintStore() };
}

const profile = () => import('../../src/screens/voice/VoiceProfileScreen');
const read = () => import('../../src/screens/voice/ReadPassageScreen');
let VoiceProfileScreen: Awaited<ReturnType<typeof profile>>['VoiceProfileScreen'];
let ReadPassageScreen: Awaited<ReturnType<typeof read>>['ReadPassageScreen'];

async function seedProfileScreen(name: GoldenName): Promise<Partial<Services>> {
  ({ VoiceProfileScreen } = await profile());
  return seedPage(name);
}

async function seedRead(name: GoldenName) {
  ({ ReadPassageScreen } = await read());
  return seedPage(name);
}

const tell = async () => {
  const { recorderHarness } = await import('../stubs/expo-audio');
  return recorderHarness;
};

// Starts the current part, lets the fake clock run the part out, and waits for its answer.
async function readPart(clipMs: number): Promise<void> {
  const clock = await tell();
  clock.ms = 0;
  await press(byTestId('read-record'));
  await until(() => (document.body.innerText.includes('Stop') ? document.body : null));
  clock.ms = clipMs;
  await frame(500);
}

// P3 a: part 1 kept, part 2 recording a few seconds in.
async function recordPartTwo(): Promise<void> {
  await readPart(12_000);
  await until(() => (document.body.innerText.includes('Part 2 of 3') ? document.body : null));
  const clock = await tell();
  clock.ms = 0;
  await press(byTestId('read-record'));
  clock.ms = 4_000;
  clock.metering = -22;
  await frame(400);
}

// P3 b: the server did not keep part 2.
async function rejectPartTwo(): Promise<void> {
  await readPart(12_000);
  await until(() => (document.body.innerText.includes('Part 2 of 3') ? document.body : null));
  await readPart(12_000);
  await until(byTestId('read-notice'));
}

// P4: three parts kept, the profile made, and Test it answered.
async function finishAndTest(): Promise<void> {
  for (const part of [1, 2, 3]) {
    await readPart(12_000);
    if (part < 3) {
      await until(() =>
        document.body.innerText.includes(`Part ${part + 1} of 3`) ? document.body : null,
      );
    }
  }
  await until(byTestId('read-done'));
  const clock = await tell();
  clock.ms = 0;
  await press(byTestId('test-it-button'));
  clock.ms = 10_000;
  await until(byTestId('test-it-result'));
  await frame(200);
}

// Scrolls Settings so the Voice profile row is in view.
export async function scrollToVoiceRow(): Promise<void> {
  await frame();
  const row = await until(byTestId('voice-profile-row'));
  row.scrollIntoView({ block: 'center' });
  await frame(100);
}

// P2 as drawn: the box ticked and the name typed, so the button is live.
async function tickAndSign(): Promise<void> {
  await press(byLabel('Create my voice profile'));
  await press(byLabel('I agree to ScribeWorks making and keeping my voice print as described'));
  const input = (await until(byLabel('Type your full name to sign'))) as HTMLInputElement;
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  set.call(input, 'Lena Fischer');
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await frame();
}

// S1: the server keeps part 1 and turns part 2 down for one reason, in its own words (ChunkReasons.LabelOf).
function partNotKept(reason: ChunkReason, reasonLabel: string): Scenario {
  return {
    nav: { title: 'Voice profile' },
    Screen: () => createElement(ReadPassageScreen, { consentId: 'consent-1' }),
    seed: async () => {
      const services = await seedRead('none');
      const api = services.voiceProfile;
      let calls = 0;
      const chunk = api.chunk;
      api.chunk = async (...args) => {
        calls++;
        api.chunkResult =
          calls === 1
            ? { ...api.chunkResult, step: 1, accepted: true }
            : { ...api.chunkResult, step: 2, accepted: false, reason, reasonLabel };
        return chunk(...args);
      };
      return services;
    },
    after: rejectPartTwo,
  };
}

// S9: the Speakers & voice group with the Voice profile row's value for one page state.
const group = () => import('../../src/screens/settings/GroupScreen');
let GroupScreen: Awaited<ReturnType<typeof group>>['GroupScreen'];
const rowValue = (name: GoldenName): Scenario => ({
  params: { group: 'speakers' },
  nav: { title: 'Speakers & voice', back: true },
  Screen: () => createElement(GroupScreen),
  seed: async () => {
    ({ GroupScreen } = await group());
    return seedPage(name);
  },
  after: scrollToVoiceRow,
});

async function ownerOnSpeakersP3(): Promise<Partial<Services>> {
  const base = speakersScenarios['p3-phone-speakers'];
  const overrides = (await base.seed?.()) ?? {};
  const repo = overrides.repo!;
  const id = harness.params.id;
  const recording = (await repo.get(id))!;
  await repo.update(id, {
    speakers: {
      ...recording.speakers!,
      owner: { number: 1, score: 0.71, modelSha: '53cab20b-fake' },
    },
  });
  return overrides;
}

export const scenarios: Record<(typeof names)[number], Scenario> = {
  'scr14-p2-consent-sheet': {
    Screen: () => createElement(VoiceProfileScreen),
    seed: () => seedProfileScreen('none'),
    after: tickAndSign,
    sheet: { ready: 'Create your voice profile' },
  },
  'scr14-p3-read-part-2': {
    nav: { title: 'Voice profile' },
    Screen: () => createElement(ReadPassageScreen, { consentId: 'consent-1' }),
    seed: () => seedRead('none'),
    after: recordPartTwo,
  },
  'scr14-p3-part-not-kept': partNotKept('too_noisy', 'Too noisy — find a quieter place'),
  'scr14-p4-ready-test-it': {
    nav: { title: 'Voice profile' },
    Screen: () => createElement(ReadPassageScreen, { consentId: 'consent-1' }),
    seed: async () => {
      const services = await seedRead('ready');
      const api = services.voiceProfile as FakeVoiceProfileApi;
      const chunk = api.chunk;
      api.chunk = async (...args) => {
        const result = await chunk(...args);
        return { ...result, ready: args[1] === 3 };
      };
      return services;
    },
    after: finishAndTest,
  },
  'scr14-p5-voice-profile-made': {
    nav: { title: 'Voice profile', back: true },
    Screen: () => createElement(VoiceProfileScreen),
    seed: () => seedProfileScreen('ready'),
  },
  'scr14-s2-off': {
    nav: { title: 'Voice profile', back: true },
    Screen: () => createElement(VoiceProfileScreen),
    seed: async () => {
      const services = await seedProfileScreen('off');
      // The golden has no deletedLabel; S2 shows the card the person sees after the admin turned profiles off.
      const api = services.voiceProfile as FakeVoiceProfileApi;
      api.pageResult = {
        ...api.pageResult,
        deletedLabel:
          "Your server's admin turned voice profiles off on 8 Dec 2026, which deleted every voice print.",
      };
      return services;
    },
  },
  'scr14-s3-make-again': {
    nav: { title: 'Voice profile', back: true },
    Screen: () => createElement(VoiceProfileScreen),
    seed: () => seedProfileScreen('needs-remake'),
  },
  'scr14-s7-sign-again': {
    nav: { title: 'Voice profile', back: true },
    Screen: () => createElement(VoiceProfileScreen),
    seed: () => seedProfileScreen('needs-consent'),
  },
  'scr14-p3-phone-speakers-you': {
    Screen: speakersScenarios['p3-phone-speakers'].Screen,
    seed: ownerOnSpeakersP3,
  },
  'scr1027-s1-too-quiet': partNotKept('too_quiet', 'Too quiet — move closer'),
  'scr1027-s1-too-loud': partNotKept('too_loud', 'Too loud — move back a little'),
  'scr1027-s1-too-noisy': partNotKept('too_noisy', 'Too noisy — find a quieter place'),
  'scr1027-s1-distorted': partNotKept(
    'clipped',
    'Distorted — move a little further from the microphone',
  ),
  'scr1027-s1-another-voice': partNotKept('another_voice', 'We heard another voice'),
  'scr1027-s1-too-little-speech': partNotKept('too_short', 'Too little speech — keep reading'),
  'scr1027-s1-not-alike': partNotKept(
    'not_alike',
    "That part doesn't sound like the rest — read it again",
  ),
  'scr1027-s2-switched-off': {
    nav: { title: 'Voice profile', back: true },
    Screen: () => createElement(VoiceProfileScreen),
    seed: () => seedProfileScreen('off'),
  },
  'scr1027-s8-make-again': {
    nav: { title: 'Voice profile', back: true },
    Screen: () => createElement(VoiceProfileScreen),
    seed: async () => {
      const services = await seedPage('needs-remake');
      ({ VoiceProfileScreen } = await profile());
      // The server lost the print, so only the phone still holds a copy.
      const api = services.voiceProfile;
      api.pageResult = {
        ...api.pageResult,
        remakeLabel: "The server can't read your voice profile any more, so make it again.",
        places: api.pageResult.places.filter((place) => place.kind === 'phone'),
      };
      return services;
    },
  },
  'scr1027-s9-on': rowValue('ready'),
  'scr1027-s9-not-set-up': rowValue('none'),
  'scr1027-s9-off': rowValue('off'),
  'scr1027-s9-sign-again': rowValue('needs-consent'),
  'scr1027-s9-make-it-again': rowValue('needs-remake'),
};
