import { scenario } from './lazy';
import type { Scenario } from '../scenario';

export const names = ['p6-settings-locked-sync'] as const;

export const scenarios: Record<(typeof names)[number], Scenario> = {
  // P6: Processing & upload, scrolled to the While-the-phone-is-locked rows (D5 moved them under Upload & storage).
  'p6-settings-locked-sync': scenario({
    screen: (s) => s.GroupScreen,
    params: { group: 'processing' },
    seed: (s) => s.seedSignedIn,
    after: (s) => s.scrollToLockedSync,
    nav: { title: 'Processing & upload', back: true },
  }),
};
