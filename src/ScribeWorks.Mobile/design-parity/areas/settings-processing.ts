import { createElement } from 'react';
import { scenario } from './lazy';
import type { Scenario } from '../scenario';

export const names = [
  'p6-settings-locked-sync',
  'p6-settings-while-recording',
  'p5-upload-and-privacy',
  'what-leaves-sheet',
] as const;

let UploadStepScenario: typeof import('./uploadScenarios').UploadStepScenario;
let UploadSectionScenario: typeof import('./uploadScenarios').UploadSectionScenario;
async function seedUpload() {
  ({ UploadStepScenario, UploadSectionScenario } = await import('./uploadScenarios'));
  return (await import('../seeds')).seedSignedIn();
}

export const scenarios: Record<(typeof names)[number], Scenario> = {
  // P6: Processing & upload, scrolled to the While-the-phone-is-locked rows (D5 moved them under Upload & storage).
  'p6-settings-locked-sync': scenario({
    screen: (s) => s.GroupScreen,
    params: { group: 'processing' },
    seed: (s) => s.seedSignedIn,
    after: (s) => s.scrollToLockedSync,
    nav: { title: 'Processing & upload', back: true },
  }),
  // P6: the same screen with Parakeet selected and Start while recording on, the state most people see.
  'p6-settings-while-recording': scenario({
    screen: (s) => s.GroupScreen,
    params: { group: 'processing' },
    seed: (s) => s.seedWhileRecording,
    after: (s) => s.scrollToLockedSync,
    nav: { title: 'Processing & upload', back: true },
  }),
  // P5: the core Upload and privacy step.
  'p5-upload-and-privacy': {
    Screen: () => createElement(UploadStepScenario),
    seed: seedUpload,
  },
  // The "What leaves this phone" sheet, opened from the Upload & storage section. The harness stub has no portal, so the
  // scenario waits for the sheet's content and then lifts its backdrop over the whole page, as s2-option-sheet does.
  'what-leaves-sheet': {
    Screen: () => createElement(UploadSectionScenario),
    seed: seedUpload,
    sheet: {
      open: async (page) => {
        await page.getByText('What leaves this phone', { exact: true }).click();
        await page.getByText('To your server', { exact: true }).waitFor();
        await page.evaluate(() => {
          for (const el of document.querySelectorAll<HTMLElement>('*')) {
            if (getComputedStyle(el).backgroundColor === 'rgba(0, 0, 0, 0.4)') {
              el.style.position = 'fixed';
              el.style.zIndex = '100';
            }
          }
        });
      },
      ready: 'To your server',
    },
  },
};
