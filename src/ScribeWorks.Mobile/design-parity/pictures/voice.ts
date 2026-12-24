// The voice profile pictures: the consent sheet, reading a passage, the end of the reading flow, and a recording where
// the phone marks the signed-in person as You. They reuse the SCR-14 scenes, with the sample person and generic device
// names (the contract golden names a person and phone models, which the docs never show).
import { createElement } from 'react';
import type { Services } from '../../src/services/Services';
import type { FakeVoiceProfileApi } from '../../src/core/voice/fakeVoiceProfileApi';
import type { Scenario } from '../scenario';
import { scenarios as scr14 } from '../scr14/voice';
import { seedPhoneFound } from './speakers';

const deviceNames: Record<string, string> = {
  'Pixel 9': 'This phone',
  'Galaxy Tab': 'Tablet',
  'iPhone 15': 'iPhone',
};

async function sample(base: Scenario): Promise<Partial<Services>> {
  const [services, { seedSession }] = await Promise.all([base.seed!(), import('./sample')]);
  const api = services.voiceProfile as FakeVoiceProfileApi;
  const page = api.pageResult;
  api.pageResult = {
    ...page,
    profile: page.profile
      ? { ...page.profile, consentLabel: 'Signed by Alex Morgan on 6 Dec 2026' }
      : page.profile,
    places: page.places.map((p) => ({ ...p, name: deviceNames[p.name] ?? p.name })),
  };
  return { ...services, ...seedSession() };
}

const fromSample = (name: string): Scenario => ({
  ...scr14[name as keyof typeof scr14],
  seed: () => sample(scr14[name as keyof typeof scr14]),
});

let YouScreen: Scenario['Screen'] = () => null;

export const scenarios: Record<string, Scenario> = {
  'pic-voice-profile-consent': fromSample('scr14-p2-consent-sheet'),
  'pic-voice-profile-reading': fromSample('scr14-p3-read-part-2'),
  'pic-voice-profile-done': fromSample('scr14-p4-ready-test-it'),
  'pic-voice-profile-you': {
    nav: { title: 'Weekly planning', back: true },
    Screen: () => createElement(YouScreen),
    seed: async () => {
      const { RecordingScreen } = await import('../../src/screens/recording/RecordingScreen');
      YouScreen = () =>
        createElement(RecordingScreen, { now: () => new Date('2026-12-05T10:48:00+07:00') });
      return seedPhoneFound({ uploaded: false, youMark: true });
    },
  },
};
