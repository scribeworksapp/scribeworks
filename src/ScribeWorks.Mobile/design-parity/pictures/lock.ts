// The "Use it with the phone locked" pictures: the Start from the lock screen setup page and the Buttons and shortcuts
// guide on each platform. The card, tile and widgets are device photos, never scenes. The app's modules load lazily.
import { scenario } from '../areas/lazy';
import type { Scenario } from '../scenario';

export const scenarios: Record<string, Scenario> = {
  // Android: the readiness list, with the Record tile not yet added.
  'pic-locked-phone-start': scenario({
    screen: (s) => s.LockStartScreen,
    seed: (s) => s.seedLockStart('android', { tileAdded: false, recordEntry: false }),
    nav: { title: 'Lock screen start', back: true },
  }),
  // Buttons and shortcuts on a Samsung phone, with Record in the app list.
  'pic-locked-phone-buttons-android': scenario({
    screen: (s) => s.ButtonsScreen,
    seed: (s) =>
      s.seedLockStart('android', { tileAdded: true, recordEntry: true, maker: 'samsung' }),
    nav: { title: 'Buttons and shortcuts', back: true },
  }),
  // The same page on an iPhone with an Action button.
  'pic-locked-phone-buttons-iphone': scenario({
    screen: (s) => s.ButtonsScreen,
    seed: (s) => s.seedLockStart('ios', { actionButton: true }),
    nav: { title: 'Buttons and shortcuts', back: true },
  }),
};
