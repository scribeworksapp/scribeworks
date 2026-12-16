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

test('a save refused with a bare error code shows plain words, not the code', async ({
  mount,
  page,
}) => {
  const component = await mount(
    <VocabularySectionStory
      routes={{
        [mine]: 'vocabulary/page-mine.json',
        'POST /api/vocabulary': {
          status: 409,
          file: 'improve-transcription/error-improve-transcription-off.json',
        },
      }}
    />,
  );

  await component.getByRole('button', { name: 'Add word' }).click();
  await page.getByLabel('Write as').fill('kubectl');
  await page.getByLabel('Heard as').fill('cube control');
  await page.getByRole('button', { name: 'Add word' }).last().click();

  await expect(page.getByRole('status')).toContainText('Could not save that word.');
  await expect(page.getByText('improve_transcription_off')).toHaveCount(0);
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

const affectedRoute = 'GET /api/vocabulary/affected?heard=cube+control';
const affectedIds = [
  '2f1c0c7e-5a3b-4a39-8c8e-0d7f4a9b1c01',
  '2f1c0c7e-5a3b-4a39-8c8e-0d7f4a9b1c02',
  '2f1c0c7e-5a3b-4a39-8c8e-0d7f4a9b1c03',
];
const addedId = '0b6f2f0e-6f51-4c1b-9d57-5d0c1f6a1a01';
const body = (calls: string[], prefix: string) =>
  JSON.parse(calls.find((c) => c.startsWith(prefix))!.replace(/^\w+ \S+ /, ''));

test('adding a word offers the re-clean, posts the ids, and Undo removes the word', async ({
  mount,
  page,
}) => {
  const component = await mount(
    <VocabularySectionStory
      routes={{
        [mine]: 'vocabulary/page-mine.json',
        [affectedRoute]: 'vocabulary/affected-three.json',
        'POST /api/vocabulary': { status: 201, file: 'vocabulary/add-result.json' },
        [`DELETE /api/vocabulary/${addedId}`]: { status: 204 },
      }}
    />,
  );

  await component.getByRole('button', { name: 'Add word' }).click();
  await page.getByLabel('Write as').fill('kubectl');
  await page.getByLabel('Heard as').fill('cube control');
  await expect(page.getByRole('checkbox', { name: /Clean 3 recordings again/ })).toBeChecked();
  await page.getByRole('button', { name: 'Add word' }).last().click();

  await expect(page.getByRole('status')).toContainText('kubectl added. 5 recordings');
  expect(body(await calls(page), 'POST /api/vocabulary ')).toMatchObject({
    cleanUpRecordingIds: affectedIds,
  });

  await page.getByRole('button', { name: 'Undo' }).click();

  await expect(page.getByRole('status')).toContainText('kubectl removed.');
  expect(await calls(page)).toContain(`DELETE /api/vocabulary/${addedId}`);
});

test('unticking the re-clean sends no ids', async ({ mount, page }) => {
  const component = await mount(
    <VocabularySectionStory
      routes={{
        [mine]: 'vocabulary/page-mine.json',
        [affectedRoute]: 'vocabulary/affected-three.json',
        'POST /api/vocabulary': { status: 201, file: 'vocabulary/add-result.json' },
      }}
    />,
  );

  await component.getByRole('button', { name: 'Add word' }).click();
  await page.getByLabel('Write as').fill('kubectl');
  await page.getByLabel('Heard as').fill('cube control');
  await page.getByRole('checkbox', { name: /Clean 3 recordings again/ }).uncheck();
  await page.getByRole('button', { name: 'Add word' }).last().click();

  await expect(page.getByRole('status')).toContainText('kubectl added.');
  expect(body(await calls(page), 'POST /api/vocabulary ')).toMatchObject({
    cleanUpRecordingIds: [],
  });
});

test('editing a word offers the re-clean and queues it', async ({ mount, page }) => {
  const id = '0b6f2f0e-6f51-4c1b-9d57-5d0c1f6a1a02';
  const component = await mount(
    <VocabularySectionStory
      routes={{
        [mine]: 'vocabulary/page-mine.json',
        'GET /api/vocabulary/affected': 'vocabulary/affected-three.json',
        [`PUT /api/vocabulary/${id}`]: 'vocabulary/term-row-minio.json',
        'POST /api/vocabulary/reclean': { status: 202, file: 'vocabulary/reclean.json' },
      }}
    />,
  );

  await component.getByRole('button', { name: 'Edit MinIO' }).click();
  await page.getByLabel('Heard as').fill('min io, mini o, minio');
  await expect(page.getByRole('checkbox', { name: /Clean 3 recordings again/ })).toBeVisible();
  await page.getByRole('button', { name: 'Save word' }).click();

  await expect(page.getByRole('status')).toContainText('Cleaning');
  await expect(page.getByRole('status').getByRole('button', { name: 'Undo' })).toBeVisible();
  expect(body(await calls(page), 'POST /api/vocabulary/reclean')).toEqual({
    recordingIds: affectedIds,
  });
});

test('a failed affected call still saves, with no re-clean offered', async ({ mount, page }) => {
  const component = await mount(
    <VocabularySectionStory
      routes={{
        [mine]: 'vocabulary/page-mine.json',
        'GET /api/vocabulary/affected': { status: 500 },
        'POST /api/vocabulary': { status: 201, file: 'vocabulary/add-result.json' },
      }}
    />,
  );

  await component.getByRole('button', { name: 'Add word' }).click();
  await page.getByLabel('Write as').fill('kubectl');
  await page.getByLabel('Heard as').fill('cube control');
  await expect
    .poll(async () => (await calls(page)).some((c) => c.includes('/affected')))
    .toBe(true);
  await expect(page.getByRole('checkbox')).toHaveCount(0);
  await page.getByRole('button', { name: 'Add word' }).last().click();

  await expect(page.getByRole('status')).toContainText('kubectl added.');
  expect(body(await calls(page), 'POST /api/vocabulary ')).toMatchObject({
    cleanUpRecordingIds: [],
  });
});

test('Applied shows the count with a muted "in N recordings", not a link', async ({ mount }) => {
  const component = await mount(
    <VocabularySectionStory routes={{ [mine]: 'vocabulary/page-mine.json' }} />,
  );

  const row = component.getByTestId('vocabulary-row').nth(1);
  await expect(row.getByTestId('applied-count')).toHaveText('17');
  await expect(row).toContainText('17 in 4 recordings');
  await expect(component.getByTestId('vocabulary-row').getByRole('link')).toHaveCount(0);
});

test('Undo of an edit puts the old forms back with a PUT', async ({ mount, page }) => {
  const id = '0b6f2f0e-6f51-4c1b-9d57-5d0c1f6a1a02';
  const component = await mount(
    <VocabularySectionStory
      routes={{
        [mine]: 'vocabulary/page-mine.json',
        [`PUT /api/vocabulary/${id}`]: 'vocabulary/term-row-minio.json',
      }}
    />,
  );

  await component.getByRole('button', { name: 'Edit MinIO' }).click();
  await page.getByLabel('Note').fill('Changed');
  await page.getByRole('button', { name: 'Save word' }).click();
  await expect(page.getByRole('status')).toContainText('MinIO saved.');
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).click();

  await expect(page.getByRole('status')).toContainText('MinIO put back.');
  const puts = (await calls(page)).filter((c) => c.startsWith('PUT'));
  expect(puts).toHaveLength(2);
  expect(JSON.parse(puts[1]!.replace(/^\w+ \S+ /, ''))).toEqual({
    writeAs: 'MinIO',
    heardAs: ['min io', 'mini o'],
    note: 'Our object store',
  });
});

test('a failed re-clean still saves and says so', async ({ mount, page }) => {
  const id = '0b6f2f0e-6f51-4c1b-9d57-5d0c1f6a1a02';
  const component = await mount(
    <VocabularySectionStory
      routes={{
        [mine]: 'vocabulary/page-mine.json',
        'GET /api/vocabulary/affected': 'vocabulary/affected-three.json',
        [`PUT /api/vocabulary/${id}`]: 'vocabulary/term-row-minio.json',
        'POST /api/vocabulary/reclean': { status: 403, file: 'vocabulary/error-forbidden.json' },
      }}
    />,
  );

  await component.getByRole('button', { name: 'Edit MinIO' }).click();
  await page.getByLabel('Heard as').fill('min io, mini o, minio');
  await expect(page.getByRole('checkbox')).toBeVisible();
  await page.getByRole('button', { name: 'Save word' }).click();

  await expect(page.getByRole('status')).toContainText('MinIO saved, but');
});

test('a failed Undo says so and leaves the word', async ({ mount, page }) => {
  const component = await mount(
    <VocabularySectionStory
      routes={{
        [mine]: 'vocabulary/page-mine.json',
        'POST /api/vocabulary': { status: 201, file: 'vocabulary/add-result.json' },
        [`DELETE /api/vocabulary/${addedId}`]: {
          status: 403,
          file: 'vocabulary/error-forbidden.json',
        },
      }}
    />,
  );

  await component.getByRole('button', { name: 'Add word' }).click();
  await page.getByLabel('Write as').fill('kubectl');
  await page.getByRole('button', { name: 'Add word' }).last().click();
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).click();

  await expect(page.getByRole('status')).toContainText(
    "Only admins can change the server's vocabulary.",
  );
});

test('an unticked re-clean stays unticked after a recount, and an unchanged edit offers none', async ({
  mount,
  page,
}) => {
  const component = await mount(
    <VocabularySectionStory
      routes={{
        [mine]: 'vocabulary/page-mine.json',
        'GET /api/vocabulary/affected': 'vocabulary/affected-three.json',
      }}
    />,
  );

  await component.getByRole('button', { name: 'Edit MinIO' }).click();
  await page.getByLabel('Note').fill('Changed');
  await page.waitForTimeout(500);
  await expect(page.getByRole('checkbox')).toHaveCount(0);
  await page.getByLabel('Heard as').fill('min io, mini o, minio');
  await page.getByRole('checkbox').uncheck();
  await page.getByLabel('Heard as').fill('min io, mini o, minio, minnow');
  await expect(page.getByRole('checkbox')).not.toBeChecked({ timeout: 2000 });
});
