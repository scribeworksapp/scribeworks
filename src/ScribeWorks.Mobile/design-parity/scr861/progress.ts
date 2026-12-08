// SCR-861 parity slot (progress): this file's screen names and scenarios, spread into screenNames.ts and scenarios.ts.
// Compare with design/scr-861-on-device-speakers/png/p1-*, p2-* and p8-* (light and dark).
// screens.spec.ts imports the names in plain Node, where the app's modules cannot load, so the screens come in from
// progressScreens.ts when a scenario is seeded.
import type { Scenario } from '../scenarios';

export const names = [
  'p1-recordings-finding-speakers',
  'p2-recording-being-processed',
  'p8-lock-card-finding-speakers',
] as const;

type Screens = typeof import('./progressScreens');
let screens: Screens | undefined;
const load = async () => (screens ??= await import('./progressScreens'));

export const scenarios: Record<(typeof names)[number], Scenario> = {
  'p1-recordings-finding-speakers': {
    Screen: () => screens!.ListScreen(),
    seed: async () => (await load()).seedList(),
  },
  'p2-recording-being-processed': {
    Screen: () => screens!.ProcessingScreen(),
    seed: async () => (await load()).seedProcessing(),
  },
  // The lock card is native; the harness draws what the presenter hands the native side.
  'p8-lock-card-finding-speakers': {
    Screen: () => screens!.LockCardPreview(),
    seed: async () => {
      await load();
      return {};
    },
  },
};
