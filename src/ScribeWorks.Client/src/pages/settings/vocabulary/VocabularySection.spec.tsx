import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import { VocabularySectionStory } from './VocabularySectionStory';

const mine = 'GET /api/vocabulary?list=mine';
const server = 'GET /api/vocabulary?list=server';
const calls = (page: Page) => page.evaluate(() => (window as unknown as { calls: string[] }).calls);

test('member sees Mine and a read-only Server tab', async ({ mount }) => {
  const component = await mount(
    <VocabularySectionStory
      routes={{
        [mine]: 'vocabulary/page-mine.json',
        [server]: 'vocabulary/page-server-member.json',
      }}
    />,
  );

  await expect(component.getByRole('tab', { name: /Mine/ })).toContainText('23');
  await expect(component.getByRole('tab', { name: /Server/ })).toContainText('41');
  await expect(component.getByTestId('vocabulary-row')).toHaveCount(4);
  await expect(component.getByText('Common word')).toBeVisible();
  await expect(component.getByText('Overrides server')).toBeVisible();
  await expect(component.getByText('spelling only')).toBeVisible();
  await expect(component.getByRole('button', { name: 'Add word' })).toBeVisible();

  await component.getByRole('tab', { name: /Server/ }).click();

  await expect(component.getByRole('cell', { name: /^Halyard/ })).toBeVisible();
  await expect(component.getByText('Only an admin can change them.')).toBeVisible();
  await expect(component.getByRole('button', { name: 'Add word' })).toHaveCount(0);
  await expect(component.getByRole('button', { name: 'Import CSV' })).toHaveCount(0);
  await expect(component.getByRole('button', { name: /^Edit|^Delete/ })).toHaveCount(0);
  await expect(component.getByRole('link', { name: 'Export CSV' })).toHaveAttribute(
    'href',
    '/api/vocabulary/export?list=server',
  );
});

test('admin can add to the server list', async ({ mount, page }) => {
  const component = await mount(
    <VocabularySectionStory
      routes={{
        [server]: 'vocabulary/page-server-admin.json',
        'POST /api/vocabulary': { status: 201, file: 'vocabulary/add-result.json' },
      }}
    />,
    { hooksConfig: { route: '/settings/vocabulary?list=server' } },
  );

  await component.getByRole('button', { name: 'Add word' }).click();
  await page.getByLabel('Write as').fill('kubectl');
  await page.getByLabel('Heard as').fill('cube control, cube cuttle');
  await page.getByRole('button', { name: 'Add word' }).last().click();

  await expect(page.getByRole('status')).toContainText(
    'kubectl added. 5 recordings are being cleaned',
  );
  const post = (await calls(page)).find((c) => c.startsWith('POST'));
  expect(JSON.parse(post!.replace(/^POST \S+ /, ''))).toMatchObject({
    list: 'server',
    writeAs: 'kubectl',
    heardAs: ['cube control', 'cube cuttle'],
    note: null,
    source: 'typed',
  });
});

test('search filters the rows', async ({ mount }) => {
  const component = await mount(
    <VocabularySectionStory
      routes={{
        [mine]: 'vocabulary/page-mine.json',
        'GET /api/vocabulary?list=mine&q=min': '__fixtures__/vocabulary-search-minio.json',
      }}
    />,
  );
  await expect(component.getByTestId('vocabulary-row')).toHaveCount(4);

  await component.getByRole('searchbox', { name: 'Find a word' }).fill('min');

  await expect(component.getByTestId('vocabulary-row')).toHaveCount(1);
  await expect(component.getByRole('cell', { name: /^MinIO/ })).toBeVisible();
});

test('Load more appends rows', async ({ mount, page }) => {
  const component = await mount(
    <VocabularySectionStory
      routes={{
        [mine]: 'vocabulary/page-mine.json',
        'GET /api/vocabulary?list=mine&skip=4': 'vocabulary/page-server-member.json',
      }}
    />,
  );
  await expect(component.getByTestId('vocabulary-row')).toHaveCount(4);

  await component.getByRole('button', { name: 'Load more' }).click();

  await expect(component.getByTestId('vocabulary-row')).toHaveCount(6);
  await expect(component.getByRole('cell', { name: /^kubectl/ })).toBeVisible();
  await expect(component.getByRole('cell', { name: /^Northwind/ })).toBeVisible();
  expect(await calls(page)).toContain('GET /api/vocabulary?list=mine&skip=4');
});

test('a blank write-as shows the field error', async ({ mount, page }) => {
  const component = await mount(
    <VocabularySectionStory
      routes={{
        [mine]: 'vocabulary/page-mine.json',
        'POST /api/vocabulary': { status: 400, file: 'vocabulary/error-field.json' },
      }}
    />,
  );

  await component.getByRole('button', { name: 'Add word' }).click();
  await page.getByRole('button', { name: 'Add word' }).last().click();

  const field = page.getByLabel('Write as');
  await expect(page.getByRole('alert')).toHaveText('Write the word the way it should appear.');
  await expect(field).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('a failed delete leaves the row', async ({ mount, page }) => {
  const id = '0b6f2f0e-6f51-4c1b-9d57-5d0c1f6a1a02';
  const component = await mount(
    <VocabularySectionStory
      routes={{
        [mine]: 'vocabulary/page-mine.json',
        [`DELETE /api/vocabulary/${id}`]: { status: 403, file: 'vocabulary/error-forbidden.json' },
      }}
    />,
  );

  await component.getByRole('button', { name: 'Delete MinIO' }).click();
  await page.getByRole('button', { name: 'Delete word' }).click();

  await expect(page.getByRole('status')).toContainText(
    "Only admins can change the server's vocabulary.",
  );
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(component.getByTestId('vocabulary-row')).toHaveCount(4);
  await expect(component.getByRole('cell', { name: /^MinIO/ })).toBeVisible();
});
