import { createElement, type ComponentType } from 'react';
import { scenario } from './lazy';
import type { Scenario } from '../scenario';

// The Who can join section and its wizard step. The app's modules can't load where the area files are read, so the
// step and its seed are imported when the scenario is seeded.
export const names = ['p11-who-can-join-admins'] as const;

let Step: ComponentType = () => null;

export const scenarios: Record<(typeof names)[number], Scenario> = {
  // P11: step 7 of 8 in a first run, an admin with no allowed domains yet. The admin's own domain is a suggestion to
  // tap, not a row, so this differs from the mock-up (D29); the descriptions follow the server (D28).
  'p11-who-can-join-admins': scenario({
    screen: () => Step,
    seed: () => async () => {
      const { createFakeAdminSetupApi } = await import('../../src/core/admin/fakeAdminSetupApi');
      const { createFakeSessionStore } = await import('../../src/core/session/fakeSessionStore');
      const { createFakeAuthHeaderSource } = await import('../../src/auth/fakeAuthHeaderSource');
      const { WhoCanJoinStep } = await import('../../src/setup/steps/WhoCanJoinStep');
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
          isAdmin: true,
        },
      });
      const adminSetup = createFakeAdminSetupApi({
        signUp: { mode: 'approval', allowedDomains: [], modeLocked: false, domainsLocked: false },
      });
      Step = () =>
        createElement(WhoCanJoinStep, {
          mode: 'first',
          progress: { index: 6, count: 8 },
          next: () => undefined,
          skip: () => undefined,
          close: () => undefined,
        });
      return { session, authHeaders: createFakeAuthHeaderSource(session), adminSetup };
    },
  }),
};
