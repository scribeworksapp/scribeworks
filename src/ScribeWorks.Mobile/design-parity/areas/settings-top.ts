import { scenario } from './lazy';
import type { Scenario } from '../scenario';

export const names = ['p6-settings-first-screen', 's2-option-sheet'] as const;

export const scenarios: Record<(typeof names)[number], Scenario> = {
  // P6: the top of Settings (Server, Your account, Agents, Transcription). S-parity takes the baseline.
  'p6-settings-first-screen': scenario({
    screen: (s) => s.SettingsScreen,
    seed: (s) => s.seedSignedIn,
    tabBar: 'settings',
  }),
  // S2: the Model options open.
  's2-option-sheet': scenario({
    screen: (s) => s.SettingsScreen,
    seed: (s) => s.seedSignedIn,
    tabBar: 'settings',
    sheet: {
      open: async (page) => {
        await page.getByRole('button', { name: /^Model,/ }).click();
      },
      ready: 'Parakeet TDT 0.6B',
    },
  }),
};
