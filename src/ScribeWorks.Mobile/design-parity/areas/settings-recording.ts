import { createElement, lazy, Suspense } from 'react';
import type { Scenario } from '../scenario';

// The Recording group's recording-start section: its scenarios are written here. The Recording group's own screen is
// X-parity's, since it draws the Permissions section too. This file shoots the optional Quick start step.
export const names = ['p8-quick-start-android', 'p8-quick-start-iphone'] as const;

// Loaded only when the scenario renders: screens.spec.ts imports this file in plain Node, where the app can't load.
const SetupScreen = lazy(async () => ({
  default: (await import('../../src/screens/setup/SetupScreen')).SetupScreen,
}));
const QuickStart = () => createElement(Suspense, { fallback: null }, createElement(SetupScreen));

const quickStart = (platform: 'android' | 'ios'): Scenario => ({
  Screen: QuickStart,
  params: { step: 'quick-start', mode: 'single' },
  seed: async () => {
    const s = await import('../seeds');
    return {
      ...(await s.seedSignedIn()),
      ...(await s.seedLockStart(platform, { actionButton: true })()),
    };
  },
});

export const scenarios: Record<(typeof names)[number], Scenario> = {
  // P8 frame with the Quick start step: the optional eyebrow, the section, Skip and Done.
  'p8-quick-start-android': quickStart('android'),
  'p8-quick-start-iphone': quickStart('ios'),
};
