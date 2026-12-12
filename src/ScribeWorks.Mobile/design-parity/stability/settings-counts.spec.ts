import { expect, test } from '@playwright/test';
import { expectStableLayout } from '../stability';

// Counts in Settings and the wizard. Each sweep also reads the text at its first and last value, so a green sweep proves
// the sweep reaches the value on screen.
async function textAt(
  page: import('@playwright/test').Page,
  screen: string,
  live: string,
  id: string,
) {
  await page.goto(`/?${new URLSearchParams({ screen, live })}`);
  await expect(page.getByTestId('phone')).toHaveAttribute('data-ready', 'yes');
  return (await page.getByTestId(id).first().innerText()).trim();
}

test('wizard counter keeps the header steady', async ({ page }) => {
  const screen = 'stab-settings-counts-wizard';
  expect(await textAt(page, screen, '1', 'wizard-step-label')).toBe('1 of 7');
  expect(await textAt(page, screen, '7', 'wizard-step-label')).toBe('7 of 7');
  await expectStableLayout(page, {
    screen,
    values: ['1', '2', '3', '4', '5', '6', '7'],
    watch: ['wizard-step-label', 'wizard-dots'],
  });
});

test('settings search count keeps the results list in place', async ({ page }) => {
  const screen = 'stab-settings-counts-search';
  expect(await textAt(page, screen, 'webhook', 'settings-search-count')).toBe('1 setting');
  expect(await textAt(page, screen, 'e', 'settings-search-count')).toMatch(/^\d\d+ settings$/);
  await expectStableLayout(page, {
    screen,
    values: ['webhook', 'vocab', 'model', 'record', 'e'],
    watch: ['settings-search-count'],
  });
});

test('vocabulary chips keep their row as counts grow', async ({ page }) => {
  const screen = 'stab-settings-counts-vocabulary';
  expect(await textAt(page, screen, '1', 'vocabulary-filters')).toContain('All 1');
  expect(await textAt(page, screen, '1000', 'vocabulary-filters')).toContain('All 1000');
  await expectStableLayout(page, {
    screen,
    values: ['1', '9', '10', '99', '100', '1000'],
    watch: ['vocabulary-filters', 'vocabulary-synced'],
  });
});

test('vocabulary word count keeps its settings row steady', async ({ page }) => {
  const screen = 'stab-settings-counts-vocabulary-row';
  expect(await textAt(page, screen, '1', 'vocabulary-row')).toContain('1 words');
  expect(await textAt(page, screen, '1000', 'vocabulary-row')).toContain('1000 words');
  await expectStableLayout(page, {
    screen,
    values: ['1', '9', '10', '99', '100', '1000'],
    watch: ['vocabulary-row'],
  });
});

test('account shared count keeps its row steady', async ({ page }) => {
  const screen = 'stab-settings-counts-account';
  expect(await textAt(page, screen, '1', 'account-shared')).toContain('1');
  expect(await textAt(page, screen, '1000', 'account-shared')).toContain('1000');
  await expectStableLayout(page, {
    screen,
    values: ['1', '9', '10', '99', '100', '1000'],
    watch: ['account-shared', 'account-role'],
  });
});

test('webhooks summary keeps its row steady', async ({ page }) => {
  const screen = 'stab-settings-counts-webhooks';
  expect(await textAt(page, screen, '1', 'webhooks-row')).toContain('1 of yours on');
  expect(await textAt(page, screen, '1000', 'webhooks-row')).toContain('1000 of yours on');
  await expectStableLayout(page, {
    screen,
    values: ['1', '9', '10', '99', '100', '1000'],
    watch: ['webhooks-row'],
  });
});
