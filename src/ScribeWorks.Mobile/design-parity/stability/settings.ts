import { createElement, lazy, Suspense } from 'react';
import { scenario } from '../areas/lazy';
import { harness } from '../harnessState';
import type { Scenario } from '../scenario';

// Stability scenarios of the settings lane. Names start `stab-settings-`. Seeds import the app lazily: screens.spec.ts
// loads this file in plain Node, where the app cannot load.
const progress = () => Number(harness.live ?? 0);

// Loaded only when the scenario renders (the Done step reads its stores through the services).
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

// The speech model sheet, open: the rows say where each model is, and the downloading one counts.
const Sheet = lazy(async () => {
  const { ModelSheet } = await import('../../src/screens/settings/sections/models/ModelSheet');
  return { default: () => createElement(ModelSheet, { open: true, onClose: () => undefined }) };
});

function doneDownloading(longestName = false): Scenario {
  return {
    Screen: () => createElement(Suspense, { fallback: null }, createElement(DoneStep)),
    seed: async () => {
      const [s, { createFakeModelStore }] = await Promise.all([
        import('../seeds'),
        import('../../src/core/transcribe/fakeTranscribe'),
      ]);
      const models = createFakeModelStore();
      await models.setLanguages([
        { code: 'en', on: true },
        { code: 'th', on: true },
      ]);
      if (longestName) {
        const [longest] = [...models.catalog()].sort((a, b) => b.name.length - a.name.length);
        await models.select(longest.id);
      }
      models.state = () => ({ status: 'downloading', progress: progress() });
      return { ...(await s.seedSignedIn()), models };
    },
  };
}

export const scenarios: Record<string, Scenario> = {
  // Settings › Speech model with Whisper small downloading: ?live= is the progress (0 to 1).
  'stab-settings-speech-downloading': scenario({
    screen: (s) => s.GroupScreen,
    params: { group: 'languages' },
    nav: { title: 'Languages & transcription', back: true },
    seed: (s) => async () => {
      const services = await s.seedSpeech(
        [
          { code: 'en', on: true },
          { code: 'th', on: true },
        ],
        'whisper-small',
        [],
      );
      const models = services.models!;
      models.state = (id) =>
        id === 'whisper-small'
          ? { status: 'downloading', progress: progress() }
          : { status: 'missing', progress: 0 };
      return services;
    },
  }),
  // Settings › Speakers & voice with the speaker models downloading: ?live= is the progress (0 to 1).
  'stab-settings-speakers-downloading': scenario({
    screen: (s) => s.GroupScreen,
    params: { group: 'speakers' },
    nav: { title: 'Speakers & voice', back: true },
    seed: () => async () => {
      const { seedSpeakerModels } = await import('../scr861/settings');
      return seedSpeakerModels({ status: 'downloading', progress: progress() });
    },
  }),
  // The speech model sheet with Whisper small downloading: ?live= is the progress (0 to 1).
  'stab-settings-sheet-downloading': {
    Screen: () => createElement(Suspense, { fallback: null }, createElement(Sheet)),
    seed: async () => {
      const s = await import('../seeds');
      const services = await s.seedSpeech(
        [
          { code: 'en', on: true },
          { code: 'th', on: true },
        ],
        'whisper-small',
        [],
      );
      services.models!.state = (id) =>
        id === 'whisper-small'
          ? { status: 'downloading', progress: progress() }
          : { status: 'missing', progress: 0 };
      return services;
    },
  },
  // The wizard's Done step with the model downloading: ?live= is the progress (0 to 1).
  'stab-settings-done-downloading': doneDownloading(),
  // The same with the longest model name in the catalog, so the title and the live value share a line that can wrap.
  'stab-settings-done-downloading-long-name': doneDownloading(true),
};
