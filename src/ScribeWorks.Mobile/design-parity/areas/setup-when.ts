import { createElement } from 'react';
import type { Scenario } from '../scenario';

// The When it runs section and its wizard step: its scenarios are written here. G3 is drawn from several tasks'
// sections, so its baselines are the cross-area parity run's.
export const names = ['p8-when-it-runs-step'] as const;

let SetupScreen: typeof import('../../src/screens/setup/SetupScreen').SetupScreen;

export const scenarios: Record<(typeof names)[number], Scenario> = {
  // P8: the optional step as Run setup again opens it, with no dots (a single step).
  'p8-when-it-runs-step': {
    params: { step: 'when-it-runs', mode: 'single' },
    seed: async () => {
      ({ SetupScreen } = await import('../../src/screens/setup/SetupScreen'));
      return {};
    },
    Screen: () => createElement(SetupScreen),
  },
};
