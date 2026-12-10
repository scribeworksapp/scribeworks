import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import type { ChunkResult } from '../../../api/voiceProfileTypes';
import { ReadStory } from './read/ReadStory';
import { VoiceStory } from './VoiceStory';

// Same viewport and scale as the mock-up shots, so the baselines pair with design/scr-14-voice-profile/png. Baselines
// come from CI's Playwright image, never from a laptop (the fonts differ). Each state is screenshotted on its own box
// (voice-notice, part-warning, test-voice-panel): the sections around them are restyled by other tasks.
test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });

const golden = <T,>(name: string) =>
  JSON.parse(
    readFileSync(
      new URL(`../../../../../contracts/voice-profiles/${name}.json`, import.meta.url),
      'utf8',
    ),
  ) as T;

const accepted = golden<ChunkResult>('chunk-result-accepted');
const rejected = golden<ChunkResult>('chunk-result-rejected');
const off = golden<Record<string, unknown>>('voice-profile-page-off');

const pageGet = (page: Page, view: Record<string, unknown>) =>
  page.route('**/api/voice-profile', (route) => route.fulfill({ json: view }));

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`design parity: states (${scheme})`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.clock.install();
    });

    test(`scr14-s1-part-failed (${scheme})`, async ({ mount, page }) => {
      let chunks = 0;
      await page.route(/\/api\/voice-profile\/chunks/, (route) => {
        chunks += 1;
        const step = Number(new URL(route.request().url()).searchParams.get('step'));
        return route.fulfill({ json: chunks === 2 ? rejected : { ...accepted, step } });
      });
      await mount(<ReadStory panel="read" />);
      for (const part of [1, 2]) {
        await expect(page.getByText('Listening', { exact: true })).toBeVisible();
        await page.clock.runFor(12_000);
        if (part === 1) await expect(page.getByText('Part 1 kept · 9 s')).toBeVisible();
      }
      const warning = page.getByTestId('part-warning');
      await expect(warning).toContainText("Part 2 wasn't kept");
      await expect(warning).toHaveScreenshot(`scr14-s1-part-failed-${scheme}.png`);
    });

    test(`scr14-s2-switched-off (${scheme})`, async ({ mount, page }) => {
      await pageGet(page, off);
      await mount(<VoiceStory />);
      const notice = page.getByTestId('voice-notice');
      await expect(notice).toContainText('Voice profiles are off on this server');
      await expect(notice).toHaveScreenshot(`scr14-s2-switched-off-${scheme}.png`);
    });

    test(`scr14-s2-deleted (${scheme})`, async ({ mount, page }) => {
      await pageGet(page, {
        ...off,
        deletedLabel:
          "Your server's admin turned voice profiles off on 8 Dec 2026, which deleted every voice print. Names already in transcripts stay.",
      });
      await mount(<VoiceStory />);
      const notice = page.getByTestId('voice-notice');
      await expect(notice).toContainText('Your voice profile was deleted');
      await expect(notice).toHaveScreenshot(`scr14-s2-deleted-${scheme}.png`);
    });

    test(`scr14-s3-make-again (${scheme})`, async ({ mount, page }) => {
      await mount(<VoiceStory golden="needs-remake" />);
      const notice = page.getByTestId('voice-notice');
      await expect(notice).toContainText('Make your profile again');
      await expect(notice).toHaveScreenshot(`scr14-s3-make-again-${scheme}.png`);
    });

    test(`scr14-s7-sign-again (${scheme})`, async ({ mount, page }) => {
      await mount(<VoiceStory golden="needs-consent" />);
      const notice = page.getByTestId('voice-notice');
      await expect(notice).toContainText('Consent needed again');
      await expect(notice).toHaveScreenshot(`scr14-s7-sign-again-${scheme}.png`);
    });

    for (const strength of ['strong', 'ok', 'weak'] as const) {
      test(`scr14-s5-test-${strength} (${scheme})`, async ({ mount, page }) => {
        await page.route('**/api/voice-profile/test', (route) =>
          route.fulfill({ json: { strength, label: `${strength} match` } }),
        );
        await mount(<ReadStory panel="test" />);
        await expect(page.getByText('Listening', { exact: true })).toBeVisible();
        await page.clock.runFor(8_000);
        await expect(page.getByTestId('test-result')).toHaveAttribute('data-strength', strength);
        await expect(page.getByTestId('test-voice-panel')).toHaveScreenshot(
          `scr14-s5-test-${strength}-${scheme}.png`,
        );
      });
    }
  });
}
