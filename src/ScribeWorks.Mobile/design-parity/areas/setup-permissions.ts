// screens.spec.ts imports the area files in plain Node, so the step loads lazily, in its own file.
import { createElement, lazy, Suspense } from 'react';
import { createFakePermissions } from '../../src/core/permissions/fakePermissions';
import type { Scenario } from '../scenario';

export const names = [
  'p3-permissions-android',
  'p3-permissions-refused-android',
  'p3-permissions-iphone',
] as const;

const Step = lazy(() => import('./setupPermissionsStep'));

function step(ios: boolean, permissions: ReturnType<typeof createFakePermissions>): Scenario {
  return {
    Screen: () => createElement(Suspense, { fallback: null }, createElement(Step, { ios })),
    seed: async () => ({ permissions }),
    after: async () => {
      await import('./setupPermissionsStep');
    },
  };
}

// P3, S5 and S6 of design/scr-1132-setup-wizard: the Permissions step on Android with only the microphone allowed, with
// the microphone refused for good, and on iPhone (no background row).
export const scenarios: Record<(typeof names)[number], Scenario> = {
  'p3-permissions-android': step(
    false,
    createFakePermissions({ microphone: 'allowed', notifications: 'ask', background: 'ask' }),
  ),
  'p3-permissions-refused-android': step(
    false,
    createFakePermissions({ microphone: 'denied', notifications: 'allowed', background: 'ask' }),
  ),
  'p3-permissions-iphone': step(
    true,
    createFakePermissions({ microphone: 'ask', notifications: 'ask', background: 'unsupported' }),
  ),
};
