import { createElement, lazy, Suspense } from 'react';
import { scenario } from '../areas/lazy';
import { harness } from '../harnessState';
import type { Scenario } from '../scenario';

// The settings lane's sweeps over states (?live= is a state, not only a number). Names start `stab-states-settings-`.
// ?live= is `missing`, `downloading:0.3`, `failed` or `ready`. Seeds import the app lazily: screens.spec.ts loads this
// file in plain Node, where the app cannot load.
type Live = { status: 'missing' | 'downloading' | 'ready' | 'failed'; progress: number };

function liveState(): Live {
  const [status, progress] = (harness.live ?? 'missing').split(':');
  return {
    status: status as Live['status'],
    progress: status === 'ready' ? 1 : Number(progress ?? 0),
  };
}

const whisper = 'whisper-small';
const thai = 'gigaspeech2-thai';
const both = [
  { code: 'en', on: true },
  { code: 'th', on: true },
];
const onlyThai = [{ code: 'th', on: true }];

// The speech model store with `selected` in the live state and every other model missing.
async function speech(selected: string, list = both) {
  const s = await import('../seeds');
  const services = await s.seedSpeech(list, selected, []);
  services.models!.state = (id) =>
    id === selected ? liveState() : { status: 'missing', progress: 0 };
  return services;
}

const group = (id: string, selected: string, list = both) =>
  scenario({
    screen: (s) => s.GroupScreen,
    params: { group: id },
    nav: { title: 'Languages & transcription', back: true },
    seed: () => () => speech(selected, list),
  });

const Sheet = lazy(async () => {
  const { ModelSheet } = await import('../../src/screens/settings/sections/models/ModelSheet');
  return { default: () => createElement(ModelSheet, { open: true, onClose: () => undefined }) };
});

const DoneStep = lazy(async () => {
  const { DoneStep: Step } = await import('../../src/setup/steps/DoneStep');
  const noop = () => undefined;
  return {
    default: () =>
      createElement(Step, {
        mode: 'first',
        progress: { index: 5, count: 6 },
        next: noop,
        skip: noop,
        close: noop,
      }),
  };
});

function done(longestName: boolean): Scenario {
  return {
    Screen: () => createElement(Suspense, { fallback: null }, createElement(DoneStep)),
    seed: async () => {
      const longest = longestName
        ? [
            ...(await import('../../src/core/transcribe/fakeTranscribe'))
              .createFakeModelStore()
              .catalog(),
          ].sort((a, b) => b.name.length - a.name.length)[0].id
        : whisper;
      return speech(longest);
    },
  };
}

const Step = lazy(async () => {
  const { SetupScreen } = await import('../../src/screens/setup/SetupScreen');
  return { default: SetupScreen };
});

export const scenarios: Record<string, Scenario> = {
  // Settings › Speech model, Whisper small (many languages), then the Vocabulary section under it.
  'stab-states-settings-model-card': group('languages', whisper),
  // The same with a model that knows one language.
  'stab-states-settings-model-card-thai': group('languages', thai, onlyThai),
  // Settings › Speakers & voice with the speaker models in the live state.
  'stab-states-settings-speakers': scenario({
    screen: (s) => s.GroupScreen,
    params: { group: 'speakers' },
    nav: { title: 'Speakers & voice', back: true },
    seed: () => async () => {
      const { seedSpeakerModels } = await import('../scr861/settings');
      return seedSpeakerModels(liveState());
    },
  }),
  // The wizard's Done step: its model line, with a short name and with the longest name in the catalog.
  'stab-states-settings-done': done(false),
  'stab-states-settings-done-long-name': done(true),
  // The model sheet, open.
  'stab-states-settings-sheet': {
    Screen: () => createElement(Suspense, { fallback: null }, createElement(Sheet)),
    seed: () => speech(whisper),
  },
  'stab-states-settings-sheet-thai': {
    Screen: () => createElement(Suspense, { fallback: null }, createElement(Sheet)),
    seed: () => speech(thai, onlyThai),
  },
  // The wizard's model step: the radio list, and "Download now" under it.
  'stab-states-settings-step': {
    params: { step: 'speech-model', mode: 'single' },
    Screen: () => createElement(Suspense, { fallback: null }, createElement(Step)),
    seed: () => speech(whisper),
  },
  // A suggestion row: Whisper small is selected and Thai first, so the Thai model is suggested under the row.
  'stab-states-settings-suggestion': group('languages', whisper, [
    { code: 'th', on: true },
    { code: 'en', on: true },
  ]),
};
