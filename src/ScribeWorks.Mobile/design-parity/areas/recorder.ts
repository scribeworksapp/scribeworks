import { scenario } from './lazy';
import type { Scenario } from '../scenario';

export const names = [
  'p7-connect-plaud',
  'p8-plaud-device',
  'p7c-connect-a-recorder-scr1133',
  'p8-recorder-scr1133',
] as const;

export const scenarios: Record<(typeof names)[number], Scenario> = {
  'p7-connect-plaud': scenario({
    screen: (s) => s.PlaudConnectScreen,
    seed: (s) => s.seedConnect,
    after: (s) => s.pickFoundDevice,
  }),
  'p8-plaud-device': scenario({ screen: (s) => s.PlaudDeviceScreen, seed: (s) => s.seedDevice }),
  // The same screens inside the static nav bar, as the mock-ups draw them.
  'p7c-connect-a-recorder-scr1133': scenario({
    screen: (s) => s.PlaudConnectScreen,
    seed: (s) => s.seedConnect,
    after: (s) => s.pickFoundDevice,
    nav: { title: 'Connect a recorder' },
  }),
  'p8-recorder-scr1133': scenario({
    screen: (s) => s.PlaudDeviceScreen,
    seed: (s) => s.seedDevice,
    nav: { title: 'Voice recorder', back: true },
  }),
};
