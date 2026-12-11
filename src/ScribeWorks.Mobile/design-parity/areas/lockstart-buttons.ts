import { scenario } from './lazy';
import type { Scenario } from '../scenario';

export const names = [
  'p11-lock-start-android',
  'p13-lock-start-iphone',
  'p15-lock-start-android-buttons',
  'p16-buttons-galaxy',
  'p17-lock-start-iphone-buttons',
  'p18-buttons-iphone',
] as const;

export const scenarios: Record<(typeof names)[number], Scenario> = {
  // P11 and P13 of design/scr-558-lock-screen-start: the lock-screen start setup page on Android and on iPhone.
  'p11-lock-start-android': scenario({
    screen: (s) => s.LockStartScreen,
    seed: (s) => s.seedLockStart('android'),
  }),
  'p13-lock-start-iphone': scenario({
    screen: (s) => s.LockStartScreen,
    seed: (s) => s.seedLockStart('ios'),
  }),
  // P14: the Lock screen tag on a list row, wrapping to its own line at the parity width.
  // SCR-559 P15 to P18 of design/scr-559-hardware-buttons: the button rows, and the guide on each platform.
  'p15-lock-start-android-buttons': scenario({
    screen: (s) => s.LockStartScreen,
    seed: (s) =>
      s.seedLockStart('android', { tileAdded: true, recordEntry: false, maker: 'samsung' }),
  }),
  'p16-buttons-galaxy': scenario({
    screen: (s) => s.ButtonsScreen,
    seed: (s) =>
      s.seedLockStart('android', { tileAdded: true, recordEntry: true, maker: 'samsung' }),
  }),
  'p17-lock-start-iphone-buttons': scenario({
    screen: (s) => s.LockStartScreen,
    seed: (s) => s.seedLockStart('ios', { actionButton: true }),
  }),
  'p18-buttons-iphone': scenario({
    screen: (s) => s.ButtonsScreen,
    seed: (s) => s.seedLockStart('ios', { actionButton: true }),
  }),
};
