import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import { readFileSync } from 'node:fs';
import type { RecordingRow, RecordingsPage } from '../api/recordingsTypes';
import { dropLive, goLive, pushLive } from '../test-support/live';
import { RecordingsStory } from './recordings/RecordingsStory';

const list = 'recordings/recordings-page.json';
// Read at run time: a static JSON import makes the client build (tsc) need src/contracts.
const golden = JSON.parse(
  readFileSync(new URL(`../../../contracts/${list}`, import.meta.url), 'utf8'),
) as RecordingsPage;

for (const scheme of ['light', 'dark'] as const) {
  test(`recordings: rows from golden (${scheme})`, async ({ mount, page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    const component = await mount(<RecordingsStory routes={{ 'GET /api/recordings': list }} />);

    await expect(component.getByRole('row')).toHaveCount(4);
    await expect(component.getByRole('link', { name: 'Plaud · 5 Dec 07:15' })).toHaveAttribute(
      'href',
      '/recordings/0b6f3a52-6c1e-4d0b-9a77-2f5f1c8e4d11',
    );
    await expect(component.getByText('9,120')).toBeVisible();
    await expect(component).toHaveScreenshot(`recordings-${scheme}.png`);
  });
}

test('recordings: header shows the total duration as HH:MM:SS', async ({ mount }) => {
  const component = await mount(<RecordingsStory routes={{ 'GET /api/recordings': list }} />);

  await expect(component.getByRole('heading', { name: /Recordings/ })).toContainText('86:12:00');
});

test('recordings: source chip filters', async ({ mount }) => {
  const component = await mount(
    <RecordingsStory
      routes={{
        'GET /api/recordings': list,
        'GET /api/recordings?source=plaud': list,
      }}
    />,
  );

  await expect(component.getByRole('button', { name: /^Plaud/ })).toBeVisible();
  await component.getByRole('button', { name: /^Plaud/ }).click();
  await expect(component.getByTestId('where')).toHaveText('/?source=plaud');
  await expect(component.getByRole('button', { name: /^Plaud/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await component.getByRole('button', { name: /^All/ }).click();
  await expect(component.getByTestId('where')).toHaveText('/');
});

test('recordings: search updates url and refetches', async ({ mount }) => {
  const component = await mount(
    <RecordingsStory
      routes={{
        'GET /api/recordings': list,
        'GET /api/recordings?q=voice': list,
      }}
    />,
  );

  await component.getByRole('searchbox').fill('voice');
  await expect(component.getByTestId('where')).toHaveText('/?q=voice');
  await expect(component.getByRole('searchbox')).toHaveValue('voice');
  await expect(component.getByRole('row')).toHaveCount(4);
});

test('list: summary column shows the pill', async ({ mount }) => {
  const component = await mount(<RecordingsStory routes={{ 'GET /api/recordings': list }} />);

  await expect(component.getByRole('columnheader', { name: 'Summary' })).toBeVisible();
  const meeting = component.getByRole('row').filter({ hasText: 'Plaud · 5 Dec 07:15' });
  await expect(meeting.getByRole('cell').nth(5)).toHaveText('Meeting');
  const none = component.getByRole('row').filter({ hasText: 'Voice note.m4a' });
  await expect(none.getByRole('cell').nth(5)).toHaveText('None · Summarise');
  await expect(component.getByRole('searchbox')).toHaveAttribute(
    'placeholder',
    'Search titles and summaries',
  );
});

test('list: summary filter sends summary=failed', async ({ mount }) => {
  const component = await mount(
    <RecordingsStory
      routes={{
        'GET /api/recordings': list,
        'GET /api/recordings?summary=failed': list,
      }}
    />,
  );

  await component.getByRole('combobox').selectOption('failed');
  await expect(component.getByTestId('where')).toHaveText('/?summary=failed');
  await expect(component.getByRole('combobox')).toHaveValue('failed');
  await component.getByRole('combobox').selectOption('');
  await expect(component.getByTestId('where')).toHaveText('/');
});

test('list: None · Summarise posts and shows Queued', async ({ mount }) => {
  const component = await mount(
    <RecordingsStory
      routes={{
        'GET /api/recordings': list,
        'POST /api/recordings/c41e8b97-0d25-4a3c-b6f8-91a2e7d05c63/summary':
          '__fixtures__/summary-card-queued.json',
      }}
    />,
  );

  const row = component.getByRole('row').filter({ hasText: 'Voice note.m4a' });
  await row.getByRole('button', { name: 'Summarise Voice note.m4a' }).click();
  await expect(row.getByRole('cell').nth(5)).toHaveText('Queued');
  await expect(component.getByRole('button', { name: /^Summarise/ })).toHaveCount(1);
});

test('recordings: empty state', async ({ mount }) => {
  const component = await mount(
    <RecordingsStory routes={{ 'GET /api/recordings': 'recordings/recordings-page-empty.json' }} />,
  );

  await expect(component.getByRole('heading', { name: 'No recordings yet' })).toBeVisible();
  await expect(component.getByRole('table')).toHaveCount(0);
});

test('recordings: load failure offers retry', async ({ mount, page }) => {
  let calls = 0;
  await page.route('**/api/recordings', (route) => {
    calls += 1;
    if (calls === 1) return route.fulfill({ status: 500, json: { error: 'boom' } });
    return route.fulfill({
      json: { rows: [], sources: [], total: 0, totalDurationMs: 0, isEmpty: true },
    });
  });
  const component = await mount(<RecordingsStory />);

  await expect(component.getByRole('alert')).toContainText('could not be loaded');
  await component.getByRole('button', { name: 'Retry' }).click();
  await expect(component.getByRole('heading', { name: 'No recordings yet' })).toBeVisible();
  expect(calls).toBe(2);
});

// Serves the golden list with the rows each request is given (the last repeats), and counts the requests. A number is
// an error status.
async function serveList(page: Page, answers: (RecordingRow[] | number)[]) {
  const served = { count: 0 };
  await page.route('**/api/recordings', (route) => {
    const rows = answers[Math.min(served.count, answers.length - 1)];
    served.count += 1;
    return typeof rows === 'number'
      ? route.fulfill({ status: rows, json: { error: 'Server error' } })
      : route.fulfill({ json: { ...golden, rows, total: rows.length } });
  });
  return served;
}

const uploaded: RecordingRow = {
  ...golden.rows[0],
  id: '3f2b9c4e-8a1d-4f6b-9e2a-7c5d1b0a4e83',
  title: 'Uploaded from the phone',
};

test('RecordingsPage_WhenRecordingChangedArrives_ShouldShowTheNewRow', async ({ mount, page }) => {
  const served = await serveList(page, [golden.rows, [uploaded, ...golden.rows]]);
  const component = await mount(<RecordingsStory />);
  await expect(component.getByRole('row')).toHaveCount(golden.rows.length + 1);

  await pushLive(page, { type: 'recordingChanged', recordingId: uploaded.id });

  await expect(component.getByRole('link', { name: uploaded.title })).toBeVisible();
  await expect(component.getByRole('row')).toHaveCount(golden.rows.length + 2);
  expect(served.count).toBe(2);
});

test('RecordingsPage_WhenRecordingDeletedArrives_ShouldDropTheRow', async ({ mount, page }) => {
  const [gone, ...kept] = golden.rows;
  const served = await serveList(page, [golden.rows, kept]);
  const component = await mount(<RecordingsStory />);
  await expect(component.getByRole('link', { name: gone.title })).toBeVisible();

  await pushLive(page, { type: 'recordingDeleted', recordingId: gone.id });

  await expect(component.getByRole('link', { name: gone.title })).toHaveCount(0);
  await expect(component.getByRole('row')).toHaveCount(kept.length + 1);
  expect(served.count).toBe(2);
});

test('RecordingsPage_WhenConnectionComesBack_ShouldReRead', async ({ mount, page }) => {
  const served = await serveList(page, [golden.rows, [uploaded, ...golden.rows]]);
  const component = await mount(<RecordingsStory />);
  await expect(component.getByRole('row')).toHaveCount(golden.rows.length + 1);

  await dropLive(page);
  await goLive(page);

  await expect(component.getByRole('link', { name: uploaded.title })).toBeVisible();
  expect(served.count).toBe(2);
});

test('RecordingsPage_WhenReReadFails_ShouldKeepTheRows', async ({ mount, page }) => {
  const served = await serveList(page, [golden.rows, 500]);
  const component = await mount(<RecordingsStory />);
  await expect(component.getByRole('row')).toHaveCount(golden.rows.length + 1);

  const failedRead = page.waitForResponse('**/api/recordings');
  await pushLive(page, { type: 'recordingChanged', recordingId: uploaded.id });
  expect((await failedRead).status()).toBe(500);
  // One frame, so React has rendered whatever the failed answer set.
  await page.evaluate(
    () => new Promise<void>((done) => requestAnimationFrame(() => setTimeout(done, 0))),
  );

  await expect(component.getByRole('alert')).toHaveCount(0);
  await expect(component.getByRole('row')).toHaveCount(golden.rows.length + 1);
  expect(served.count).toBe(2);
});

test('RecordingsPage_WhenReReadSucceedsAfterFailure_ShouldClearTheError', async ({
  mount,
  page,
}) => {
  const served = await serveList(page, [500, golden.rows]);
  const component = await mount(<RecordingsStory />);
  await expect(component.getByRole('alert')).toContainText('could not be loaded');

  await pushLive(page, { type: 'recordingChanged', recordingId: uploaded.id });

  await expect(component.getByRole('row')).toHaveCount(golden.rows.length + 1);
  await expect(component.getByRole('alert')).toHaveCount(0);
  expect(served.count).toBe(2);
});
