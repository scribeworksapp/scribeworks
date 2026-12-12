import { expect, test } from '@playwright/test';
import { expectStableLayout } from '../stability';

const progress = ['0', '0.05', '0.09', '0.1', '0.55', '0.99'];

test('finding speakers notice keeps its height', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-speakers-shared-notice',
    values: progress,
    watch: ['phone-speakers-notice', 'phone-speakers-retrying', 'below-notice'],
  });
  for (const [live, text] of [
    ['0.05', 'Finding speakers 5%'],
    ['0.99', 'Finding speakers 99%'],
  ]) {
    await page.goto(`/?screen=stab-speakers-shared-notice&live=${live}`);
    await expect(page.getByTestId('phone-speakers-retrying')).toContainText(text);
  }
});

test('processing steps keep their height while the phone finds speakers', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-speakers-shared-steps',
    values: progress,
    watch: ['step-speakers', 'step-detail-speakers', 'step-transcribe', 'step-upload'],
  });
  for (const [live, text] of [
    ['0.05', '5%'],
    ['0.99', '99%'],
  ]) {
    await page.goto(`/?screen=stab-speakers-shared-steps&live=${live}`);
    await expect(page.getByTestId('step-detail-speakers')).toHaveText(text);
  }
});

test('processing steps keep their height as the speaker count grows', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-speakers-shared-found',
    values: ['1', '9', '10', '99', '100'],
    watch: ['step-speakers', 'step-title-speakers', 'step-transcribe', 'step-upload'],
  });
  await page.goto('/?screen=stab-speakers-shared-found&live=100');
  await expect(page.getByTestId('step-title-speakers')).toContainText('Found 100 speakers');
});

test('people panel keeps its Found line as the count grows', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-speakers-shared-panel',
    values: ['1', '9', '10', '99', '100'],
    watch: ['phone-speakers-found'],
  });
  await page.goto('/?screen=stab-speakers-shared-panel&live=10');
  await expect(page.getByTestId('phone-speakers-found')).toContainText('10 people');
});

test('shared recording player controls stay put while time counts down', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-speakers-shared-player',
    values: ['9', '59', '600', '3599', '3600'],
    watch: ['recording-player', 'player-times', 'player-elapsed'],
  });
  // The kit compares height and x. The player is docked, so its y must hold too, and so must the right edge of the
  // remaining time, which is where the eye reads it.
  for (const width of [412, 360]) {
    const seen = new Set<string>();
    for (const live of ['9', '3600']) {
      await page.goto(
        `/?screen=stab-speakers-shared-player&live=${live}&width=${width}&fontScale=1.3`,
      );
      await expect(page.getByTestId('phone')).toHaveAttribute('data-ready', 'yes');
      await expect(page.getByTestId('player-remaining')).toContainText(
        live === '9' ? '-0:09' : '-1:00:00',
      );
      const player = (await page.getByTestId('recording-player').boundingBox())!;
      const remaining = (await page.getByTestId('player-remaining').boundingBox())!;
      seen.add(`${player.y.toFixed(1)} ${(remaining.x + remaining.width).toFixed(1)}`);
    }
    expect(seen.size, `y and right edge at ${width} dp`).toBe(1);
  }
});

test('shared recording meta line stays on one line for any length', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-speakers-shared-meta',
    values: ['0:09', '0:59', '10:00', '59:59', '1:00:00'],
    watch: ['shared-banner', 'shared-meta-text', 'view-only-pill'],
  });
  await page.goto('/?screen=stab-speakers-shared-meta&live=1:00:00&width=412&fontScale=1');
  await expect(page.getByTestId('shared-meta-text')).toContainText('1:00:00');
});
