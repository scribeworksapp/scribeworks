import { scenario } from './lazy';
import type { Scenario } from '../scenario';

export const names = ['p7-connect-plaud', 'p8-plaud-device'] as const;

export const scenarios: Record<(typeof names)[number], Scenario> = {
  'p7-connect-plaud': scenario({
    screen: (s) => s.PlaudConnectScreen,
    seed: (s) => s.seedConnect,
    after: (s) => s.pickFoundDevice,
  }),
  'p8-plaud-device': scenario({ screen: (s) => s.PlaudDeviceScreen, seed: (s) => s.seedDevice }),
};
