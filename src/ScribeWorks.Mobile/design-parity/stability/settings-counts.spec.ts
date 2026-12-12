import { expect, test, type Page } from '@playwright/test';
import { expectStableLayout } from '../stability';

// Counts in Settings and the wizard. Each sweep also reads the text at its first and last value, so a green sweep proves
// the sweep reaches the value on screen. The text is checked with a retrying assertion: the screen may still be filling in.
async function openAt(page: Page, screen: string, live: string, id: string) {
  await page.goto(`/?${new URLSearchParams({ screen, live })}`);
  await expect(page.getByTestId('phone')).toHaveAttribute('data-ready', 'yes');
  return page.getByTestId(id).first();
}

test('wizard counter keeps the header steady', async ({ page }) => {
  const screen = 'stab-settings-counts-wizard';
  await expect(await openAt(page, screen, '1', 'wizard-step-label')).toHaveText('1 of 7');
  await expect(await openAt(page, screen, '7', 'wizard-step-label')).toHaveText('7 of 7');
  await expectStableLayout(page, {
    screen,
    values: ['1', '2', '3', '4', '5', '6', '7'],
    watch: ['wizard-step-label', 'wizard-dots'],
  });
});

test('settings search count keeps the results list in place', async ({ page }) => {
  const screen = 'stab-settings-counts-search';
  await expect(await openAt(page, screen, 'webhook', 'settings-search-count')).toHaveText(
    '1 setting',
  );
  await expect(await openAt(page, screen, 'e', 'settings-search-count')).toHaveText(
    /^\d\d+ settings$/,
  );
  await expectStableLayout(page, {
    screen,
    values: ['webhook', 'vocab', 'model', 'record', 'e'],
    watch: ['settings-search-count'],
  });
});

test('vocabulary chips keep their row as counts grow', async ({ page }) => {
  const screen = 'stab-settings-counts-vocabulary';
  await expect(await openAt(page, screen, '1', 'vocabulary-filters')).toContainText('All 1');
  await expect(await openAt(page, screen, '1000', 'vocabulary-filters')).toContainText('All 1000');
  await expectStableLayout(page, {
    screen,
    values: ['1', '9', '10', '99', '100', '1000'],
    watch: ['vocabulary-filters', 'vocabulary-synced'],
  });
});

test('vocabulary word count keeps its settings row steady', async ({ page }) => {
  const screen = 'stab-settings-counts-vocabulary-row';
  await expect(await openAt(page, screen, '1', 'vocabulary-row')).toContainText('1 words');
  await expect(await openAt(page, screen, '1000', 'vocabulary-row')).toContainText('1000 words');
  await expectStableLayout(page, {
    screen,
    values: ['1', '9', '10', '99', '100', '1000'],
    watch: ['vocabulary-row'],
  });
});

test('account shared count keeps its row steady', async ({ page }) => {
  const screen = 'stab-settings-counts-account';
  await expect(await openAt(page, screen, '1', 'account-shared')).toContainText('1');
  await expect(await openAt(page, screen, '1000', 'account-shared')).toContainText('1000');
  await expectStableLayout(page, {
    screen,
    values: ['1', '9', '10', '99', '100', '1000'],
    watch: ['account-shared', 'account-role'],
  });
});

test('webhooks summary keeps its row steady', async ({ page }) => {
  const screen = 'stab-settings-counts-webhooks';
  await expect(await openAt(page, screen, '1', 'webhooks-row')).toContainText('1 of yours on');
  await expect(await openAt(page, screen, '1000', 'webhooks-row')).toContainText(
    '1000 of yours on',
  );
  await expectStableLayout(page, {
    screen,
    values: ['1', '9', '10', '99', '100', '1000'],
    watch: ['webhooks-row'],
  });
});
