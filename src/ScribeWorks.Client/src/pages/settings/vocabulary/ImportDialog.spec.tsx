import { expect, test } from '@playwright/experimental-ct-react';
import { ImportDialogStory } from './ImportDialogStory';

const csv = {
  name: 'words.csv',
  mimeType: 'text/csv',
  buffer: Buffer.from('write_as,heard_as,note\nNorthwind,north wind,\n'),
};

test("preview shows each row's outcome and the problem row number", async ({ mount, page }) => {
  await mount(<ImportDialogStory />);
  await page.getByLabel('CSV file').setInputFiles(csv);

  const rows = page.getByTestId('import-row');
  await expect(rows).toHaveCount(5);
  await expect(rows.nth(0)).toContainText('New');
  await expect(rows.nth(1)).toContainText('Adds 1 heard-as');
  await expect(rows.nth(2)).toContainText('New · common word');
  await expect(rows.nth(3)).toContainText('Skipped · already there');
  await expect(rows.nth(4)).toContainText('31');
  await expect(rows.nth(4)).toContainText('Row 31 · no write-as');
  await expect(page.getByTestId('import-summary')).toHaveText(
    '2 new · 1 adds heard-as forms · 1 skipped · 1 problem.',
  );
  await expect(page.getByRole('button', { name: 'Import 3 words' })).toBeEnabled();
  expect(await page.evaluate(() => window.calls)).toEqual([
    expect.stringContaining('POST /api/vocabulary/import/preview'),
  ]);
});

test('import then offers to clean up affected recordings', async ({ mount, page }) => {
  await mount(<ImportDialogStory />);
  await page.getByLabel('CSV file').setInputFiles(csv);
  await page.getByRole('button', { name: 'Import 3 words' }).click();

  await expect(page.getByTestId('import-result')).toHaveText('Added 2 words and 1 heard-as form.');
  const banner = page.getByTestId('reclean-banner');
  await expect(banner).toContainText('4 other recordings say “cube control”');
  await expect(banner.getByRole('button', { name: 'Clean up 4 recordings' })).toBeVisible();
  await expect(banner.getByRole('button', { name: 'Not now' })).toBeVisible();
  expect(await page.evaluate(() => window.imported)).toBe(1);
});

test('Clean up posts the affected ids', async ({ mount, page }) => {
  await mount(<ImportDialogStory />);
  await page.getByLabel('CSV file').setInputFiles(csv);
  await page.getByRole('button', { name: 'Import 3 words' }).click();
  await page.getByRole('button', { name: /^Clean up/ }).click();

  await expect(page.getByTestId('reclean-banner')).toContainText('Cleaning up 1 recording now.');
  const calls = await page.evaluate(() => window.calls ?? []);
  expect(calls.at(-1)).toBe(
    'POST /api/vocabulary/reclean {"recordingIds":["2f1c0c7e-5a3b-4a39-8c8e-0d7f4a9b1c01"]}',
  );
});

test('a too-large file shows the error', async ({ mount, page }) => {
  await mount(
    <ImportDialogStory
      fail={{
        'POST /api/vocabulary/import/preview': {
          status: 400,
          error: 'That file is over 1 MB. Split it and import the parts.',
          field: 'csv',
        },
      }}
    />,
  );
  await page.getByLabel('CSV file').setInputFiles(csv);

  await expect(page.getByTestId('import-error')).toHaveText(
    'That file is over 1 MB. Split it and import the parts.',
  );
  await expect(page.getByTestId('import-row')).toHaveCount(0);
});

test('a failed import keeps the preview', async ({ mount, page }) => {
  await mount(
    <ImportDialogStory
      fail={{ 'POST /api/vocabulary/import': { status: 500, error: 'The import failed.' } }}
    />,
  );
  await page.getByLabel('CSV file').setInputFiles(csv);
  await page.getByRole('button', { name: 'Import 3 words' }).click();

  await expect(page.getByTestId('import-error')).toHaveText('The import failed.');
  await expect(page.getByTestId('import-row')).toHaveCount(5);
  await expect(page.getByRole('button', { name: 'Import 3 words' })).toBeEnabled();
});

test('each outcome shows as a pill and the chosen file is named', async ({ mount, page }) => {
  await mount(<ImportDialogStory />);
  await page.getByLabel('CSV file').setInputFiles(csv);

  await expect(page.getByTestId('import-file')).toContainText('words.csv');
  const pills = page.getByTestId('import-pill');
  await expect(pills).toHaveCount(5);
  const outcomes = ['New', 'Adds 1 heard-as', 'New · common word', 'Skipped · already there'];
  for (const [i, text] of outcomes.entries()) {
    await expect(pills.nth(i)).toHaveText(text);
    await expect(page.getByTestId('import-row').nth(i).getByTestId('import-pill')).toBeVisible();
  }
  await expect(pills.nth(4)).toHaveText('Row 31 · no write-as');
  await expect(page.getByTestId('import-row').nth(4)).toHaveAttribute('data-outcome', 'problem');
});
