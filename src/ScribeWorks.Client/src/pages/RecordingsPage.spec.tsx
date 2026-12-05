import { expect, test } from '@playwright/experimental-ct-react';
import { RecordingsStory } from './recordings/RecordingsStory';

const list = 'recordings/recordings-page.json';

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
    return route.fulfill({ json: { rows: [], sources: [], total: 0, isEmpty: true } });
  });
  const component = await mount(<RecordingsStory />);

  await expect(component.getByRole('alert')).toContainText('could not be loaded');
  await component.getByRole('button', { name: 'Retry' }).click();
  await expect(component.getByRole('heading', { name: 'No recordings yet' })).toBeVisible();
  expect(calls).toBe(2);
});
