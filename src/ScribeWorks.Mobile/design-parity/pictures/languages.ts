// The phone page pictures for languages and speech models: the Languages & transcription group, the speech model sheet
// and the Transcribe again sheet. See README.md. The app's modules load lazily, inside `seed`.
import type { Page } from '@playwright/test';
import { scenario } from '../areas/lazy';
import type { Scenario } from '../scenario';

const nav = { title: 'Languages & transcription', back: true };
const whisperSmall = 'whisper-small';

// Alex signed in, with English and Thai on and Japanese off, and Whisper small on the phone.
const seedLanguageList = (downloaded: string[]) => (s: typeof import('../seeds')) => async () => ({
  ...(await s.seedSpeech(
    [
      { code: 'en', on: true },
      { code: 'th', on: true },
      { code: 'ja', on: false },
    ],
    whisperSmall,
    downloaded,
  )),
  ...(await import('./sample')).seedSession(),
});

// The harness stub has no portal, so the sheet is lifted over the whole page, as the other sheet scenes do.
async function openModelSheet(page: Page) {
  await page.getByTestId('speech-model-row').click();
  await page
    .getByText('A change applies to recordings transcribed from now on.', { exact: true })
    .waitFor();
  await page.evaluate(() => {
    for (const el of document.querySelectorAll<HTMLElement>('*')) {
      if (getComputedStyle(el).backgroundColor === 'rgba(0, 0, 0, 0.4)') {
        el.style.position = 'fixed';
        el.style.zIndex = '100';
        const sheet = el.firstElementChild as HTMLElement | null;
        if (sheet) sheet.style.maxHeight = '90%';
      }
    }
  });
}

export const scenarios: Record<string, Scenario> = {
  'pic-phone-languages': scenario({
    screen: (s) => s.GroupScreen,
    params: { group: 'languages' },
    seed: (s) => seedLanguageList([whisperSmall])(s),
    nav,
    tabBar: 'settings',
  }),
  'pic-phone-speech-models': scenario({
    screen: (s) => s.GroupScreen,
    params: { group: 'languages' },
    seed: (s) => seedLanguageList([whisperSmall])(s),
    nav,
    sheet: {
      open: openModelSheet,
      ready: 'A change applies to recordings transcribed from now on.',
    },
  }),
  // The sheet from a recording's menu, on a recording heard in English and Thai.
  'pic-phone-transcribe-again': scenario({
    screen: (s) => s.recordingAt1048,
    nav: { title: 'Supplier call, Bangkok', back: true },
    seed: (s) => async () => ({
      ...(await s.seedMixedRecordingOnPhone()),
      ...(await import('./sample')).seedSession(),
    }),
    sheet: {
      open: async (page) => {
        await page.getByRole('button', { name: 'More', exact: true }).click();
        await page.getByText('Transcribe again', { exact: true }).click();
      },
      ready: 'As recorded',
    },
  }),
};
