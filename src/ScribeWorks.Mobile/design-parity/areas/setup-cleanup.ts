import { createElement } from 'react';
import type { Scenario } from '../scenario';
import { createFakeRecordingsApi } from '../../src/core/upload/fakeUpload';

// The optional Clean-up step, opened from the Finish setting up card (P8). The Clean-up & summaries group is shot by
// the X-parity task, because its summary lines come from several areas.
export const names = ['p8-an-optional-step-opened-from-the-card'] as const;

let SetupScreen: typeof import('../../src/screens/setup/SetupScreen').SetupScreen;

export const scenarios: Record<(typeof names)[number], Scenario> = {
  'p8-an-optional-step-opened-from-the-card': {
    params: { step: 'cleanup', mode: 'single' },
    Screen: () => createElement(SetupScreen),
    seed: async () => {
      ({ SetupScreen } = await import('../../src/screens/setup/SetupScreen'));
      return { api: createFakeRecordingsApi() };
    },
  },
};
