import { scenario } from './lazy';
import type { Scenario } from '../scenario';

export const names = ['p6-settings-first-screen', 's2-option-sheet'] as const;

export const scenarios: Record<(typeof names)[number], Scenario> = {
  // P6: the top of Settings (Server, Your account, Agents, Transcription). S-parity takes the baseline.
  'p6-settings-first-screen': scenario({
    screen: (s) => s.SettingsScreen,
    seed: (s) => s.seedSignedIn,
    tabBar: 'settings',
    fontScale13: true,
  }),
  // S2: the Model options open. The harness stub has no portal: it draws a sheet inside the section that mounts it, so the
  // rows after it paint over it. On the device the sheet is portalled to the screen, so the scenario lifts the stub's
  // backdrop to a fixed layer over the whole page to draw what the device draws.
  's2-option-sheet': scenario({
    screen: (s) => s.SettingsScreen,
    seed: (s) => s.seedSignedIn,
    tabBar: 'settings',
    sheet: {
      open: async (page) => {
        await page.getByRole('button', { name: /^Model,/ }).click();
        // The backdrop has to be drawn before it can be lifted.
        await page.getByText('Parakeet TDT 0.6B').first().waitFor();
        await page.evaluate(() => {
          for (const el of document.querySelectorAll<HTMLElement>('*')) {
            if (getComputedStyle(el).backgroundColor === 'rgba(0, 0, 0, 0.4)') {
              el.style.position = 'fixed';
              el.style.zIndex = '100';
            }
          }
        });
      },
      ready: 'Parakeet TDT 0.6B',
    },
  }),
};
