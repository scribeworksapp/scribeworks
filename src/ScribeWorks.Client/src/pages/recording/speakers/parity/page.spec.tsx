import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright';
import type { RecordingPage } from '../../../../api/recordingsTypes';
import { goldenFile, goldenRecordingId, type GoldenName } from '../goldens';
import { matchNoteText } from '../MatchNote';
import { SpeakersStory } from '../SpeakersStory';
import { testIds } from '../testIds';
import {
  w10HintNoAudio,
  w7bLoneMatched,
  w7cSharedViewer,
  w7dNotMeCleared,
  w7eHandRename,
  w7PhoneMatched,
} from './fixtures';

// Same viewport and scale as the mock-up shots, so the baselines pair with design/scr-5-speakers/png.
// Baselines come from CI's playwright-report artifact, never from a laptop (the fonts differ).
test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });

const route = { hooksConfig: { route: `/recordings/${goldenRecordingId}` } };

function loadGolden(name: GoldenName): RecordingPage {
  return JSON.parse(
    readFileSync(
      new URL(`../../../../../../contracts/${goldenFile(name)}`, import.meta.url),
      'utf8',
    ),
  ) as RecordingPage;
}

async function serve(page: Page, view: RecordingPage) {
  await page.route(`**/api/recordings/${goldenRecordingId}`, (r) =>
    r.request().method() === 'GET' ? r.fulfill({ json: view }) : r.fallback(),
  );
}

async function assertMatchCopy(card: Locator, view: RecordingPage) {
  await expect(card.getByTestId(testIds.matchNote)).toHaveText(matchNoteText);
  const named = view.speakers.rows.filter((row) => row.name !== null);
  for (const row of named) {
    await expect(card.locator(`[data-speaker-id="${row.id}"]`)).not.toContainText('Is this you?');
  }
}

const screens: { name: string; golden: GoldenName; wait: string }[] = [
  { name: 'w6-recording-with-speakers', golden: 'speakers', wait: 'Mara Okafor' },
  { name: 's9-identifying', golden: 'identifying', wait: 'Identifying speakers 40%' },
  { name: 's10-failed', golden: 'failed', wait: 'Retry' },
  { name: 's11-one-speaker', golden: 'one-speaker', wait: 'One speaker' },
  { name: 's12-needs-audio', golden: 'needs-audio', wait: 'Needs the audio' },
  { name: 's14-many-speakers', golden: 'many-speakers', wait: 'Speakers · 9' },
  { name: 'scr14-w7-you-matched', golden: 'speakers-matched', wait: 'Is this you?' },
];

test.describe('design parity: W6 and states S9–S12, S14 in light and dark', () => {
  for (const screen of screens) {
    for (const scheme of ['light', 'dark'] as const) {
      test(`${screen.name} (${scheme})`, async ({ mount, page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        const golden = loadGolden(screen.golden);
        if (screen.golden === 'speakers-matched') {
          await serve(page, golden);
        }
        const component = await mount(
          <SpeakersStory
            golden={screen.golden === 'speakers-matched' ? undefined : screen.golden}
          />,
          route,
        );
        const card = component.getByTestId(testIds.speakersCard);

        await expect(card).toContainText(screen.wait);
        if (screen.golden === 'speakers-matched') {
          await assertMatchCopy(card, golden);
        }
        await expect(page).toHaveScreenshot(`${screen.name}-${scheme}.png`, { fullPage: true });
      });
    }
  }
});

test.describe('design parity: W7 menu with Not me in light and dark', () => {
  for (const scheme of ['light', 'dark'] as const) {
    test(`scr14-w7-not-me-menu (${scheme})`, async ({ mount, page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      const component = await mount(<SpeakersStory golden="speakers-matched" />, route);
      const card = component.getByTestId(testIds.speakersCard);

      await card.getByRole('button', { name: 'Actions for Joel', exact: true }).click();
      await expect(card.getByTestId(testIds.notMeMenuItem)).toBeVisible();
      await expect(card).toHaveScreenshot(`scr14-w7-not-me-menu-${scheme}.png`);
    });
  }
});

test.describe('design parity: SCR-1027 W7 on phone in light and dark', () => {
  for (const scheme of ['light', 'dark'] as const) {
    test(`scr1027-w7-phone-matched (${scheme})`, async ({ mount, page }) => {
      const view = w7PhoneMatched();
      await page.emulateMedia({ colorScheme: scheme });
      await serve(page, view);
      const component = await mount(<SpeakersStory />, route);
      const card = component.getByTestId(testIds.speakersCard);

      await expect(card).toContainText('Found on phone');
      await expect(card).toContainText(view.speakers.footerLabel!);
      await assertMatchCopy(card, view);
      await expect(page).toHaveScreenshot(`scr1027-w7-phone-matched-${scheme}.png`, {
        fullPage: true,
      });
    });
  }
});

test.describe('design parity: SCR-1027 W7b–e card variants in light and dark', () => {
  const variants: {
    name: string;
    view: () => RecordingPage;
    setup?: (card: Locator) => Promise<void>;
    expectNote?: boolean;
  }[] = [
    {
      name: 'scr1027-w7b-lone-matched-menu',
      view: w7bLoneMatched,
      async setup(card) {
        const row = card.locator('[data-speaker-id]').first();
        await row.getByRole('button', { name: 'Actions for Joel', exact: true }).click();
        await expect(row.getByRole('menuitem', { name: 'Merge into…' })).toHaveCount(0);
        await expect(row.getByTestId(testIds.notMeMenuItem)).toBeVisible();
      },
    },
    {
      name: 'scr1027-w7c-shared-viewer',
      view: w7cSharedViewer,
      expectNote: false,
      async setup(card) {
        await expect(card.getByRole('listitem', { name: 'Mara Okafor' })).toContainText('You');
        await expect(card.getByText('You', { exact: true })).toHaveCount(1);
        await expect(card.getByTestId(testIds.matchChip)).toHaveCount(0);
        await expect(card.getByTestId(testIds.isThisYou)).toHaveCount(0);
        await expect(card.getByTestId(testIds.matchNote)).toHaveCount(0);
      },
    },
    {
      name: 'scr1027-w7d-not-me-cleared',
      view: w7dNotMeCleared,
      async setup(card) {
        await expect(card.getByText('You', { exact: true })).toHaveCount(0);
      },
    },
    { name: 'scr1027-w7e-hand-rename', view: w7eHandRename },
  ];

  for (const variant of variants) {
    for (const scheme of ['light', 'dark'] as const) {
      test(`${variant.name} (${scheme})`, async ({ mount, page }) => {
        const view = variant.view();
        await page.emulateMedia({ colorScheme: scheme });
        await serve(page, view);
        const component = await mount(<SpeakersStory />, route);
        const card = component.getByTestId(testIds.speakersCard);
        if (variant.setup) await variant.setup(card);
        if (variant.expectNote !== false) await assertMatchCopy(card, view);
        await expect(card).toHaveScreenshot(`${variant.name}-${scheme}.png`);
      });
    }
  }
});

test.describe('design parity: SCR-1027 W10 phone owner hint in light and dark', () => {
  for (const scheme of ['light', 'dark'] as const) {
    test(`scr1027-w10-hint-no-audio (${scheme})`, async ({ mount, page }) => {
      const view = w10HintNoAudio();
      await page.emulateMedia({ colorScheme: scheme });
      await serve(page, view);
      const component = await mount(<SpeakersStory />, route);
      const card = component.getByTestId(testIds.speakersCard);

      await expect(card.getByTestId(testIds.isThisYou)).toHaveCount(1);
      await expect(card.getByTestId(testIds.matchChip)).toHaveCount(0);
      await expect(card.getByTestId(testIds.matchNote)).toHaveText(matchNoteText);
      await expect(
        card.getByRole('button', { name: 'Identify again', exact: true }),
      ).toBeDisabled();
      await expect(card).toHaveScreenshot(`scr1027-w10-hint-no-audio-${scheme}.png`);
    });
  }
});

test.describe('design parity: Matched chip tooltip in light and dark', () => {
  for (const scheme of ['light', 'dark'] as const) {
    test(`scr1027-w7-matched-tooltip (${scheme})`, async ({ mount, page }) => {
      const view = loadGolden('speakers-matched');
      await page.emulateMedia({ colorScheme: scheme });
      await serve(page, view);
      const component = await mount(<SpeakersStory />, route);
      // As drawn: on the matched speaker's first turn in the transcript.
      const turn = component.getByTestId(testIds.turnHeader).filter({ hasText: 'Matched' }).first();
      const chip = turn.getByTestId(testIds.matchChip);

      await chip.focus();
      await expect(page.getByRole('tooltip')).toHaveText('Recognised from your voice profile');
      await expect(turn).toHaveScreenshot(`scr1027-w7-matched-tooltip-${scheme}.png`);
    });
  }
});
