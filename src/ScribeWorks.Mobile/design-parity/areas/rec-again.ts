import { scenario } from './lazy';
import type { Scenario } from '../scenario';

export const names = ['a3-transcribe-again'] as const;

// A3: the Transcribe again sheet, opened from the recording's menu on a recording heard in English and Thai.
export const scenarios: Record<(typeof names)[number], Scenario> = {
  'a3-transcribe-again': scenario({
    screen: (s) => s.recordingAt1048,
    nav: { title: 'Supplier call, Bangkok', back: true },
    seed: (s) => s.seedMixedRecording,
    sheet: {
      open: async (page) => {
        await page.getByRole('button', { name: 'More', exact: true }).click();
        await page.getByText('Transcribe again', { exact: true }).click();
      },
      ready: 'As recorded',
    },
  }),
};
