// screens.spec.ts imports the area files in plain Node, so the step loads lazily, in its own file.
import { createElement, lazy, Suspense } from 'react';
import { createFakeModelStore } from '../../src/core/transcribe/fakeTranscribe';
import type { Scenario } from '../scenario';

export const names = ['p2-languages-and-speech-model'] as const;

const Step = lazy(() => import('./setupLanguagesStep'));

// P2 of design/scr-1132-setup-wizard, now the languages step only: Whisper small chosen and not on the phone yet. The
// language is the one row (SCR-1128's two-language list isn't built), pre-picked from the phone's locale in first mode.
export const scenarios: Record<(typeof names)[number], Scenario> = {
  'p2-languages-and-speech-model': {
    Screen: () => createElement(Suspense, { fallback: null }, createElement(Step)),
    seed: async () => ({
      models: {
        ...createFakeModelStore(),
        state: () => ({ status: 'missing' as const, progress: 0 }),
      },
    }),
    after: async () => {
      await import('./setupLanguagesStep');
    },
  },
};
