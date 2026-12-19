import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright';
import type { RecordingPage } from '../../../../api/recordingsTypes';
import { goldenFile, goldenRecordingId, type GoldenName } from '../goldens';
import { SpeakersStory } from '../SpeakersStory';
import { testIds } from '../testIds';

// Same viewport and scale as the mock-up shots, so the baselines pair with design/scr-1630-shared-voice-matching/png.
// Baselines come from the CI Playwright image, never from a laptop (the fonts differ).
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

// W10c: Sam's view when Lena's voice only came close. Lena's row is the plain Speaker N the server sends then.
function w10cWeakMatch(): RecordingPage {
  const view = loadGolden('speakers-shared-owner');
  const lena = view.speakers.rows.find((r) => r.name === 'Lena Fischer')!;
  Object.assign(lena, {
    name: null,
    label: `Speaker ${lena.number}`,
    initials: String(lena.number),
    match: null,
    matchTip: null,
    unmatch: null,
    unmatchLabel: null,
  });
  view.speakers.matchNote =
    'Matched names come from voice profiles. Names you give by hand are never changed.';
  return view;
}

const shots: {
  name: string;
  view: () => RecordingPage;
  setup?: (card: Locator) => Promise<void>;
  expectNote: string;
}[] = [
  {
    name: 'scr1630-w9-owner-menu',
    view: () => loadGolden('speakers-shared-owner'),
    expectNote: 'colleagues who signed for it',
    async setup(card) {
      await card.getByRole('button', { name: 'Actions for Lena Fischer' }).click();
      await expect(card.getByRole('menuitem', { name: 'Not Lena Fischer' })).toBeVisible();
    },
  },
  {
    name: 'scr1630-w10-viewer',
    view: () => loadGolden('speakers-shared-viewer'),
    expectNote: 'Matched names come from voice profiles.',
    async setup(card) {
      await expect(card.getByTestId(testIds.matchChip)).toHaveCount(2);
    },
  },
  {
    name: 'scr1630-w10b-named',
    view: () => loadGolden('speakers-shared-named'),
    expectNote: "You're named here from your voice profile. Wrong? Not me",
    async setup(card) {
      await expect(card.getByRole('button', { name: 'Not me' })).toBeVisible();
    },
  },
  {
    name: 'scr1630-w10c-weak-match',
    view: w10cWeakMatch,
    expectNote: 'Names you give by hand are never changed.',
    async setup(card) {
      await expect(card.getByTestId(testIds.matchChip)).toHaveCount(1);
      await expect(card.getByTestId(testIds.isThisYou)).toHaveCount(0);
    },
  },
];

test.describe('design parity: shared matching W9–W10c in light and dark', () => {
  for (const shot of shots) {
    for (const scheme of ['light', 'dark'] as const) {
      test(`${shot.name} (${scheme})`, async ({ mount, page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await serve(page, shot.view());
        const component = await mount(<SpeakersStory />, route);
        const card = component.getByTestId(testIds.speakersCard);

        await expect(card.getByTestId(testIds.matchNote)).toContainText(shot.expectNote);
        if (shot.setup) await shot.setup(card);
        await expect(card).toHaveScreenshot(`${shot.name}-${scheme}.png`);
      });
    }
  }
});

test.describe('design parity: shared matching W9 tooltip in light and dark', () => {
  for (const scheme of ['light', 'dark'] as const) {
    test(`scr1630-w9-lena-tooltip (${scheme})`, async ({ mount, page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await serve(page, loadGolden('speakers-shared-owner'));
      const component = await mount(<SpeakersStory />, route);
      const turn = component
        .getByTestId(testIds.turnHeader)
        .filter({ hasText: 'Lena Fischer' })
        .first();

      await turn.getByTestId(testIds.matchChip).focus();
      await expect(page.getByRole('tooltip')).toHaveText("Recognised from Lena's voice profile");
      await expect(turn).toHaveScreenshot(`scr1630-w9-lena-tooltip-${scheme}.png`);
    });
  }
});
