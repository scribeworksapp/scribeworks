import { scenario } from './lazy';
import type { Scenario } from '../scenario';

// Every screen that draws sections of more than one wave-1 task (G1, and the groups that combine two tasks' sections).
export const names = [
  'p6-settings-first-screen',
  'p6-settings',
  's2-option-sheet',
  'p10-settings-cleanup',
  'p15-settings-proxy',
] as const;

export const scenarios: Record<(typeof names)[number], Scenario> = {
  // G1: the account card and the group list. The tab bar and font scale 1.3 are shot too.
  'p6-settings-first-screen': scenario({
    screen: (s) => s.SettingsScreen,
    seed: (s) => s.seedSignedIn,
    tabBar: 'settings',
    fontScale13: true,
  }),
  'p6-settings': scenario({ screen: (s) => s.SettingsScreen, seed: (s) => s.seedSignedIn }),
  // S2: the Model options open, in Languages & transcription. The harness stub has no portal: it draws a sheet inside the
  // section that mounts it, so the rows after it paint over it. On the device the sheet is portalled to the screen, so the
  // scenario lifts the stub's backdrop to a fixed layer over the whole page to draw what the device draws. It waits for the
  // sheet's content first: BottomSheet presents it in an effect, so the backdrop does not exist until React has committed.
  's2-option-sheet': scenario({
    screen: (s) => s.GroupScreen,
    params: { group: 'languages' },
    seed: (s) => s.seedSignedIn,
    nav: { title: 'Languages & transcription', back: true },
    sheet: {
      open: async (page) => {
        await page.getByRole('button', { name: /^Model,/ }).click();
        await page.getByText('Parakeet TDT 0.6B', { exact: true }).waitFor();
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
  // SCR-10 P10: Clean-up & summaries with the vocabulary seeded.
  'p10-settings-cleanup': scenario({
    screen: (s) => s.GroupScreen,
    params: { group: 'cleanup' },
    seed: (s) => s.seedSignedInWithVocabulary,
    after: (s) => s.scrollToCleanup,
    nav: { title: 'Clean-up & summaries', back: true },
  }),
  // SCR-8 P15 and P13, and SCR-806 P15: Account & server behind a sign-in proxy. The account section reads the sign-in
  // method and this phone's row with fetch.
  'p15-settings-proxy': scenario({
    screen: (s) => s.GroupScreen,
    params: { group: 'account' },
    seed: (s) => s.seedSettingsProxy,
    nav: { title: 'Account & server', back: true },
  }),
};
