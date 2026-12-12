import { expect, test } from '@playwright/test';
import { expectStableLayout } from '../stability';

const remaining = ['9', '59', '600', '3599', '3600'];
const progress = ['0', '0.05', '0.09', '0.1', '0.55', '0.99', '1'];
const parts = ['0', '1', '9', '10', '11'];

test('player controls stay put while time counts down', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-recording-player',
    values: remaining,
    watch: ['recording-player', 'recording-scrubber', 'player-elapsed'],
  });
  for (const [live, text] of [
    ['9', '-0:09'],
    ['3600', '-1:00:00'],
  ]) {
    await page.goto(`/?screen=stab-recording-player&live=${live}`);
    await expect(page.getByTestId('phone')).toHaveAttribute('data-ready', 'yes');
    await expect(page.getByTestId('player-remaining')).toContainText(text);
  }
});

test('recording header keeps its height while processing', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-recording-header',
    values: progress,
    watch: ['recording-meta', 'state-pill-transcribing', 'recording-tabs', 'status-line'],
  });
  for (const [live, text] of [
    ['0.05', 'Transcribing 5%'],
    ['0.99', 'Transcribing 99%'],
  ]) {
    await page.goto(`/?screen=stab-recording-header&live=${live}`);
    await expect(page.getByTestId('phone')).toHaveAttribute('data-ready', 'yes');
    await expect(page.getByTestId('state-pill-transcribing')).toContainText(text);
  }
});

test('status line keeps its height while a stage runs', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-recording-notices',
    values: progress,
    watch: ['status-line', 'recording-tabs'],
  });
  for (const [live, text] of [
    ['0.05', 'Transcribing 5%'],
    ['0.99', 'Transcribing 99%'],
  ]) {
    await page.goto(`/?screen=stab-recording-notices&live=${live}`);
    await expect(page.getByTestId('phone')).toHaveAttribute('data-ready', 'yes');
    await expect(page.getByTestId('status-line')).toContainText(text);
  }
});

test('summary progress keeps its height', async ({ page }) => {
  await expectStableLayout(page, {
    screen: 'stab-recording-summary',
    values: parts,
    watch: ['summary-progress', 'summary-status', 'summary-status-bar'],
  });
  for (const [live, text] of [
    ['1', 'part 2 of 12'],
    ['11', 'part 12 of 12'],
  ]) {
    await page.goto(`/?screen=stab-recording-summary&live=${live}`);
    await expect(page.getByTestId('phone')).toHaveAttribute('data-ready', 'yes');
    await expect(page.getByTestId('summary-status')).toContainText(text);
  }
});
