import type { Scenario } from '../scenario';
import { scenario } from './lazy';

export const names = ['p6b-settings-lower'] as const;

export const scenarios: Record<(typeof names)[number], Scenario> = {
  // P6b: Settings scrolled to Upload, Clean-up, AI, Recording (with the haptics switch) and While the phone is locked.
  'p6b-settings-lower': scenario({
    screen: (s) => s.SettingsScreen,
    seed: (s) => s.seedSignedIn,
    after: (s) => s.scrollToLockedSync,
    tabBar: 'settings',
  }),
};
