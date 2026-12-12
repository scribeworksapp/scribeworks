import { scenario } from './lazy';
import type { Scenario } from '../scenario';

export const names = [
  'p1-sign-in',
  'p5-sources',
  'p1-sign-in-scr1133',
  'p5-sources-scr1133',
] as const;

export const scenarios: Record<(typeof names)[number], Scenario> = {
  'p1-sign-in': scenario({ screen: (s) => s.SignInScreen, after: (s) => s.typeServer }),
  'p5-sources': scenario({ screen: (s) => s.SourcesScreen, seed: (s) => s.seedPairedDevice }),
  'p1-sign-in-scr1133': scenario({
    screen: (s) => s.SignInScreen,
    after: (s) => s.typeServer,
    nav: { title: 'Sign in' },
  }),
  'p5-sources-scr1133': scenario({
    screen: (s) => s.SourcesScreen,
    seed: (s) => s.seedPairedDevice,
    tabBar: 'sources',
  }),
};
