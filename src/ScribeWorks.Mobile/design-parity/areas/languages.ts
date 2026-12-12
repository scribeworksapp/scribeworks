import type { Page } from '@playwright/test';
import { scenario } from './lazy';
import type { Scenario } from '../scenario';

export const names = [
  'p3-add-a-language',
  'p4-empty-list',
  'm5-settings-with-a-suggestion',
  'm6-speech-model-sheet',
  'm7-model-without-the-default-language',
  'm8-parakeet-with-thai-in-the-list',
] as const;

const whisperSmall = 'whisper-small';

// The harness stub has no portal, so the add sheet is lifted over the whole page, as the other sheet scenarios do.
async function openAddSheet(page: Page) {
  await page.getByRole('button', { name: 'Add a language', exact: true }).click();
  await page.getByText('Added', { exact: true }).first().waitFor();
  await page.evaluate(() => {
    for (const el of document.querySelectorAll<HTMLElement>('*')) {
      if (getComputedStyle(el).backgroundColor === 'rgba(0, 0, 0, 0.4)') {
        el.style.position = 'fixed';
        el.style.zIndex = '100';
        // The real sheet stops at 90% of the screen and scrolls; the stub has no limit.
        const sheet = el.firstElementChild as HTMLElement | null;
        if (sheet) sheet.style.maxHeight = '90%';
      }
    }
  });
}

// Opens the speech model sheet from the model row and lifts it over the page, as the add sheet is.
async function openModelSheet(page: Page) {
  await page.getByText('On this phone', { exact: false }).first().click();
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

export const scenarios: Record<(typeof names)[number], Scenario> = {
  // P3: English and Thai are in the list, so the sheet greys them with "Added".
  'p3-add-a-language': scenario({
    screen: (s) => s.GroupScreen,
    params: { group: 'languages' },
    seed: (s) => () =>
      s.seedLanguages(
        [
          { code: 'en', on: true },
          { code: 'th', on: true },
        ],
        whisperSmall,
      ),
    nav: { title: 'Languages & transcription', back: true },
    sheet: { open: openAddSheet, ready: 'Added' },
  }),
  // P4: nothing in the list, which is what everyone who had Detect starts with.
  'p4-empty-list': scenario({
    screen: (s) => s.GroupScreen,
    params: { group: 'languages' },
    seed: (s) => () => s.seedLanguages([], whisperSmall),
    nav: { title: 'Languages & transcription', back: true },
    tabBar: 'settings',
  }),
  // M5: Thai first, English and Japanese (off); Whisper small is on the phone, and the Thai model is suggested.
  'm5-settings-with-a-suggestion': {
    ...scenario({
      screen: (s) => s.GroupScreen,
      params: { group: 'languages' },
      seed: (s) => () =>
        s.seedSpeech(
          [
            { code: 'th', on: true },
            { code: 'en', on: true },
            { code: 'ja', on: false },
          ],
          whisperSmall,
          [whisperSmall],
        ),
      nav: { title: 'Languages & transcription', back: true },
      tabBar: 'settings',
    }),
    fontScale13: true,
  },
  // M6: the sheet over M5; nothing but Whisper small is downloaded.
  'm6-speech-model-sheet': scenario({
    screen: (s) => s.GroupScreen,
    params: { group: 'languages' },
    seed: (s) => () =>
      s.seedSpeech(
        [
          { code: 'th', on: true },
          { code: 'en', on: true },
        ],
        whisperSmall,
        [whisperSmall],
      ),
    nav: { title: 'Languages & transcription', back: true },
    sheet: {
      open: openModelSheet,
      ready: 'A change applies to recordings transcribed from now on.',
    },
  }),
  // M7: the Thai model is picked, and English is the default language.
  'm7-model-without-the-default-language': scenario({
    screen: (s) => s.GroupScreen,
    params: { group: 'languages' },
    seed: (s) => () =>
      s.seedSpeech(
        [
          { code: 'en', on: true },
          { code: 'th', on: true },
        ],
        'gigaspeech2-thai',
        ['gigaspeech2-thai'],
      ),
    nav: { title: 'Languages & transcription', back: true },
    tabBar: 'settings',
  }),
  // M8: Parakeet doesn't know Thai, so the row is greyed and the list is kept.
  'm8-parakeet-with-thai-in-the-list': scenario({
    screen: (s) => s.GroupScreen,
    params: { group: 'languages' },
    seed: (s) => () =>
      s.seedSpeech(
        [
          { code: 'en', on: true },
          { code: 'de', on: true },
          { code: 'th', on: true },
        ],
        'parakeet-tdt-0.6b-int8',
        ['parakeet-tdt-0.6b-int8'],
      ),
    nav: { title: 'Languages & transcription', back: true },
    tabBar: 'settings',
  }),
};
