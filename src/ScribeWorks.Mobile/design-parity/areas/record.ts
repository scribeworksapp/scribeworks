import { scenario } from './lazy';
import type { Scenario } from '../scenario';

export const names = [
  'p3-record',
  'p3-new-recording-scr1133',
  'p10-record-notifications-off',
] as const;

export const scenarios: Record<(typeof names)[number], Scenario> = {
  'p3-record': scenario({
    screen: (s) => s.RecordScreen,
    seed: (s) => s.seedRecord(true),
    after: (s) => () => s.driveMeter(767000),
  }),
  // P3 of design/scr-1133-phone-density, at the new sizes: the nav bar, the 44 mono timer and the 72 dp button.
  'p3-new-recording-scr1133': scenario({
    screen: (s) => s.RecordScreen,
    seed: (s) => s.seedRecord(false),
    after: (s) => () => s.driveMeter(767000),
    nav: { title: 'New recording', back: true },
  }),
  // P10 of design/scr-560-lock-screen: the same recording with notifications off, so the banner shows.
  'p10-record-notifications-off': scenario({
    screen: (s) => s.RecordScreen,
    seed: (s) => s.seedRecord(false),
    after: (s) => () => s.driveMeter(41000),
  }),
};
