import { createElement, lazy, Suspense } from 'react';
import type { Scenario } from '../scenario';

// The Vocabulary section and its wizard step. The section sits in the Languages & transcription group, whose screen is
// X-parity's, so this file shoots the optional step (P8 frame).
export const names = ['vocabulary-step'] as const;

// Loaded only when the scenario renders: screens.spec.ts imports this file in plain Node, where the app can't load.
const SetupScreen = lazy(async () => ({
  default: (await import('../../src/screens/setup/SetupScreen')).SetupScreen,
}));

export const scenarios: Record<(typeof names)[number], Scenario> = {
  'vocabulary-step': {
    Screen: () => createElement(Suspense, { fallback: null }, createElement(SetupScreen)),
    params: { step: 'vocabulary', mode: 'single' },
    seed: async () => (await import('../seeds')).seedSignedInWithVocabulary(),
  },
};
