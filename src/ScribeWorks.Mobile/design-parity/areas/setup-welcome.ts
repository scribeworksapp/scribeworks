import { createElement, lazy, Suspense } from 'react';
import { scenario } from './lazy';
import type { Scenario } from '../scenario';

// The wizard's Welcome step (P1) in first-run mode.
export const names = ['p1-welcome'] as const;

const SetupScreen = lazy(async () => ({
  default: (await import('../../src/screens/setup/SetupScreen')).SetupScreen,
}));

// The mock-up's account: Priya Shah on scribe.example.com, a phone that has never run setup.
async function seedFirstRun() {
  const [{ createFakeSessionStore }, { createFakeSetupStore }, { createFakeAdminSetupApi }] =
    await Promise.all([
      import('../../src/core/session/fakeSessionStore'),
      import('../../src/core/setup/fakeSetupStore'),
      import('../../src/core/admin/fakeAdminSetupApi'),
    ]);
  const session = createFakeSessionStore({
    serverUrl: 'https://scribe.example.com',
    secret: 'swd_harness',
    deviceId: 'd1',
    me: {
      signedIn: true,
      name: 'Priya Shah',
      email: 'priya@example.com',
      photoUrl: null,
      state: 'approved',
      isAdmin: false,
    },
  });
  return {
    session,
    setup: createFakeSetupStore({ seen: false, steps: {} }),
    adminSetup: createFakeAdminSetupApi(),
  };
}

export const scenarios: Record<(typeof names)[number], Scenario> = {
  'p1-welcome': scenario({
    screen: () => () => createElement(Suspense, { fallback: null }, createElement(SetupScreen)),
    params: { mode: 'first' },
    seed: () => seedFirstRun,
  }),
};
