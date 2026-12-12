import { createElement } from 'react';
import type { ModelState } from '../../src/core/transcribe/ModelStore';
import type { Scenario } from '../scenario';
import { scrollToVoiceRow, seedPage } from '../scr14/voice';
import { seedSpeakerModels } from '../scr861/settings';

// The Speakers & voice group and its optional wizard step: the speaker models row (SCR-861 P6, P7) and the voice profile row (SCR-14 P1).
export const names = [
  'p6-settings-transcription-speakers',
  'p7-speaker-models-download',
  'scr14-p1-settings-voice-profile',
  'setup-speakers-step',
] as const;

let SetupScreen: typeof import('../../src/screens/setup/SetupScreen').SetupScreen;
let GroupScreen: typeof import('../../src/screens/settings/GroupScreen').GroupScreen;
async function seedGroup(state: ModelState | null) {
  ({ GroupScreen } = await import('../../src/screens/settings/GroupScreen'));
  ({ SetupScreen } = await import('../../src/screens/setup/SetupScreen'));
  return state ? seedSpeakerModels(state) : seedPage('ready');
}

const base = {
  params: { group: 'speakers' },
  nav: { title: 'Speakers & voice', back: true },
  Screen: () => createElement(GroupScreen),
};

export const scenarios: Record<(typeof names)[number], Scenario> = {
  'p6-settings-transcription-speakers': {
    ...base,
    seed: () => seedGroup({ status: 'ready', progress: 1 }),
  },
  // There is no "Models on this phone" page yet; the closest surface is the Speaker models row, part way through.
  'p7-speaker-models-download': {
    ...base,
    seed: () => seedGroup({ status: 'downloading', progress: 0.4 }),
  },
  'scr14-p1-settings-voice-profile': {
    ...base,
    seed: () => seedGroup(null),
    after: scrollToVoiceRow,
  },
  // The optional step, opened from the Finish setting up card.
  'setup-speakers-step': {
    params: { step: 'speakers', mode: 'single' },
    Screen: () => createElement(SetupScreen),
    seed: () => seedGroup({ status: 'ready', progress: 1 }),
  },
};
