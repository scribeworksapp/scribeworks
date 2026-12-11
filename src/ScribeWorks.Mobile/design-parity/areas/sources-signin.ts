import { scenario } from './lazy';
import type { Scenario } from '../scenario';

export const names = ['p1-sign-in', 'p5-sources'] as const;

export const scenarios: Record<(typeof names)[number], Scenario> = {
  'p1-sign-in': scenario({ screen: (s) => s.SignInScreen, after: (s) => s.typeServer }),
  'p5-sources': scenario({ screen: (s) => s.SourcesScreen, seed: (s) => s.seedPairedDevice }),
};
