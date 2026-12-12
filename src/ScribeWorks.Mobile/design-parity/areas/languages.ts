import type { Page } from '@playwright/test';
import { scenario } from './lazy';
import type { Scenario } from '../scenario';

export const names = ['p3-add-a-language', 'p4-empty-list'] as const;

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
};
