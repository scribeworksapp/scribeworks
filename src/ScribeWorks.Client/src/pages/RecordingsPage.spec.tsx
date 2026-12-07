import { expect, test } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright';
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

test('RecordingsTable_LockScreenRow_ShowsTag', async ({ mount }) => {
  const component = await mount(<RecordingsStory routes={{ 'GET /api/recordings': list }} />);

  await expect(component.getByRole('row').nth(1)).toContainText('Lock screen');
  await expect(component.getByTestId('lock-screen-tag')).toHaveCount(1);
});

test('RecordingsTable_AppRow_NoTag', async ({ mount }) => {
  const component = await mount(<RecordingsStory routes={{ 'GET /api/recordings': list }} />);

  await expect(component.getByRole('row')).toHaveCount(4);
  for (const index of [2, 3]) {
    await expect(component.getByRole('row').nth(index)).not.toContainText('Lock screen');
  }
});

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
  await component
    .getByRole('group', { name: 'Source' })
    .getByRole('button', { name: /^All/ })
    .click();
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
  const none = component.getByRole('row').filter({ hasText: 'Phone mic · 4 Dec 16:40' });
  await expect(none.getByRole('cell').nth(5)).toHaveText('None · Summarise');
  // Summaries are the owner's: a row shared with the caller shows the pill without Summarise.
  const shared = component.getByRole('row').filter({ hasText: 'Voice note.m4a' });
  await expect(shared.getByRole('cell').nth(5)).toHaveText('None');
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

  await component.getByRole('combobox', { name: /^Summary/ }).selectOption('failed');
  await expect(component.getByTestId('where')).toHaveText('/?summary=failed');
  await expect(component.getByRole('combobox', { name: /^Summary/ })).toHaveValue('failed');
  await component.getByRole('combobox', { name: /^Summary/ }).selectOption('');
  await expect(component.getByTestId('where')).toHaveText('/');
});

test('list: None · Summarise posts and shows Queued', async ({ mount }) => {
  const component = await mount(
    <RecordingsStory
      routes={{
        'GET /api/recordings': list,
        'POST /api/recordings/7d2c9e10-3a4b-4f6e-8b21-5e0a9c3d7f42/summary':
          '__fixtures__/summary-card-queued.json',
      }}
    />,
  );

  const row = component.getByRole('row').filter({ hasText: 'Phone mic · 4 Dec 16:40' });
  await row.getByRole('button', { name: 'Summarise Phone mic · 4 Dec 16:40' }).click();
  await expect(row.getByRole('cell').nth(5)).toHaveText('Queued');
  // The only other None row is shared with the caller, so no Summarise button is left.
  await expect(component.getByRole('button', { name: /^Summarise/ })).toHaveCount(0);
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
      json: {
        rows: [],
        sources: [],
        total: 0,
        totalDurationMs: 0,
        isEmpty: true,
        owner: 'mine',
        counts: { mine: 0, sharedWithMe: 0, all: 0 },
      },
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

// Serves the golden list for any owner filter, with the rows and counts given.
async function serveOwner(page: Page, rows: RecordingRow[], isEmpty = false) {
  const asked: string[] = [];
  await page.route(/\/api\/recordings(\?.*)?$/, (route) => {
    asked.push(new URL(route.request().url()).search);
    return route.fulfill({ json: { ...golden, rows, total: rows.length, isEmpty } });
  });
  return asked;
}

const ownRows = golden.rows.filter((r) => r.access === 'owner');
const otherOwnedRow: RecordingRow = {
  ...golden.rows[0],
  ownerName: 'Priya Shah',
  access: 'view',
  sharingLabel: null,
  sharedLabel: '4 Dec · with you',
};

const sharedRows: RecordingRow[] = [
  { ...golden.rows[0], sharedLabel: '4 Dec · with you' },
  {
    ...golden.rows[0],
    id: '5a1b2c3d-0000-4000-8000-000000000001',
    title: 'Weekly team sync',
    ownerName: 'Priya Shah',
    sharedLabel: 'Link · 2 Dec',
  },
];

test('RecordingsPage_WhenDefault_ShouldShowMineWithFromPhone', async ({ mount, page }) => {
  const asked = await serveOwner(page, golden.rows);
  const component = await mount(<RecordingsStory />);

  await expect(component.getByRole('button', { name: /^Mine/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(component.getByRole('columnheader', { name: 'From phone' })).toBeVisible();
  await expect(component.getByRole('columnheader', { name: 'Owner' })).toHaveCount(0);
  expect(asked).toEqual(['']);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`RecordingsPage_WhenSharedWithMe_ShouldShowOwnerAndShared (${scheme})`, async ({
    mount,
    page,
  }) => {
    await page.emulateMedia({ colorScheme: scheme });
    const asked = await serveOwner(page, sharedRows);
    const component = await mount(<RecordingsStory />);

    await component
      .getByRole('group', { name: 'Owner' })
      .getByRole('button', { name: /^Shared with me/ })
      .click();

    await expect(component.getByTestId('where')).toHaveText('/?owner=others');
    await expect(component.getByRole('columnheader', { name: 'Owner' })).toBeVisible();
    await expect(component.getByRole('columnheader', { name: 'Shared' })).toBeVisible();
    await expect(component.getByRole('columnheader', { name: 'From phone' })).toHaveCount(0);
    await expect(component.getByText('Link · 2 Dec')).toBeVisible();
    await expect(component.getByRole('cell', { name: /Priya Shah/ })).toBeVisible();
    expect(asked).toContain('?owner=others');
    await expect(component).toHaveScreenshot(`recordings-shared-with-me-${scheme}.png`);
  });
}

test('RecordingsPage_WhenAll_ShouldMixOwnAndOthersLabels', async ({ mount, page }) => {
  await serveOwner(page, [...ownRows, otherOwnedRow]);
  const component = await mount(<RecordingsStory />);

  await component
    .getByRole('group', { name: 'Owner' })
    .getByRole('button', { name: /^All/ })
    .click();

  await expect(component.getByTestId('where')).toHaveText('/?owner=all');
  await expect(component.getByRole('cell', { name: 'Private' })).toBeVisible();
  const rowFor = (title: string) => component.getByRole('row', { name: new RegExp(title) });
  await expect(rowFor('Plaud · 5 Dec 07:15')).toContainText('Shared · 2');
  await expect(rowFor('Phone mic · 4 Dec 16:40')).toContainText('Private');
  await expect(rowFor(otherOwnedRow.title)).toContainText('Priya Shah');
  await expect(rowFor(otherOwnedRow.title)).toContainText('4 Dec · with you');
});

test('RecordingsPage_WhenOwnerFilterChosen_ShouldNarrowByOwnerName', async ({ mount, page }) => {
  await serveOwner(page, sharedRows);
  const component = await mount(<RecordingsStory />);
  await component
    .getByRole('group', { name: 'Owner' })
    .getByRole('button', { name: /^Shared with me/ })
    .click();
  await expect(component.getByRole('row')).toHaveCount(3);

  await component.getByRole('combobox', { name: /^Owner/ }).selectOption('Priya Shah');

  await expect(component.getByRole('row')).toHaveCount(2);
  await expect(component.getByRole('link', { name: 'Weekly team sync' })).toBeVisible();
});

test('RecordingsPage_WhenMineClicked_ShouldDropOwnerFromUrl', async ({ mount, page }) => {
  await serveOwner(page, golden.rows);
  const component = await mount(<RecordingsStory />);
  await component
    .getByRole('group', { name: 'Owner' })
    .getByRole('button', { name: /^All/ })
    .click();
  await expect(component.getByTestId('where')).toHaveText('/?owner=all');

  await component
    .getByRole('group', { name: 'Owner' })
    .getByRole('button', { name: /^Mine/ })
    .click();

  await expect(component.getByTestId('where')).toHaveText('/');
});

// Serves a list whose counts say what each category holds; the owner filter in the request picks the rows.
async function serveCategories(
  page: Page,
  counts: RecordingsPage['counts'],
  rowsFor: (owner: string | null) => RecordingRow[],
) {
  await page.route(/\/api\/recordings(\?.*)?$/, (route) => {
    const owner = new URL(route.request().url()).searchParams.get('owner');
    const rows = rowsFor(owner);
    return route.fulfill({ json: { ...golden, rows, total: rows.length, isEmpty: false, counts } });
  });
}

const ownerGroup = (c: Locator) => c.getByRole('group', { name: 'Owner' });

test('RecordingsPage_WhenOwnRecordingsButNothingShared_ShouldSayNothingShared', async ({
  mount,
  page,
}) => {
  await serveCategories(page, { mine: 2, sharedWithMe: 0, all: 2 }, (o) =>
    o === 'others' ? [] : ownRows,
  );
  const component = await mount(<RecordingsStory />);

  await ownerGroup(component)
    .getByRole('button', { name: /^Shared with me/ })
    .click();

  await expect(component.getByText('Nothing has been shared with you yet.')).toBeVisible();
  await expect(component.getByText('No recordings match.')).toHaveCount(0);
});

test('RecordingsPage_WhenSharedButNoOwnRecordings_ShouldSayNoOwnRecordingsOnMine', async ({
  mount,
  page,
}) => {
  await serveCategories(page, { mine: 0, sharedWithMe: 1, all: 1 }, (o) =>
    o === 'others' || o === 'all' ? [otherOwnedRow] : [],
  );
  const component = await mount(<RecordingsStory />);

  await expect(component.getByText('You have no recordings of your own yet.')).toBeVisible();
  await expect(component.getByRole('heading', { name: 'No recordings yet' })).toHaveCount(0);
});

test('RecordingsPage_WhenSearchMatchesNothingInANonEmptyCategory_ShouldSayNoMatch', async ({
  mount,
  page,
}) => {
  await serveCategories(page, { mine: 2, sharedWithMe: 0, all: 2 }, () => ownRows);
  await page.route(/\/api\/recordings\?q=zzz$/, (route) =>
    route.fulfill({
      json: {
        ...golden,
        rows: [],
        total: 0,
        isEmpty: false,
        counts: { mine: 2, sharedWithMe: 0, all: 2 },
      },
    }),
  );
  const component = await mount(<RecordingsStory />);

  await component.getByRole('searchbox').fill('zzz');

  await expect(component.getByText('No recordings match.')).toBeVisible();
});

test('RecordingsPage_WhenOwnerNameNoLongerInRows_ShouldResetTheOwnerFilter', async ({
  mount,
  page,
}) => {
  await serveOwner(page, sharedRows);
  const component = await mount(<RecordingsStory />, { hooksConfig: { route: '/?owner=others' } });
  await component.getByRole('combobox', { name: /^Owner/ }).selectOption('Priya Shah');
  await expect(component.getByRole('row')).toHaveCount(2);

  await page.unroute(/\/api\/recordings(\?.*)?$/);
  await serveOwner(page, [sharedRows[0]]);
  await component.getByRole('searchbox').fill('candidate');

  await expect(component.getByRole('combobox', { name: /^Owner/ })).toHaveValue('');
  await expect(component.getByRole('row')).toHaveCount(2);
  await expect(component.getByRole('link', { name: sharedRows[0].title })).toBeVisible();
});

test('RecordingsPage_WhenMountedAtOwnerOthers_ShouldKeepOwnerInSearchAndSourceRequests', async ({
  mount,
  page,
}) => {
  const asked = await serveOwner(page, sharedRows);
  const component = await mount(<RecordingsStory />, { hooksConfig: { route: '/?owner=others' } });
  await expect(component.getByRole('columnheader', { name: 'Owner' })).toBeVisible();

  await component.getByRole('searchbox').fill('sync');
  await expect(component.getByTestId('where')).toHaveText('/?owner=others&q=sync');
  await component
    .getByRole('group', { name: 'Source' })
    .getByRole('button', { name: /^Plaud/ })
    .click();

  await expect(component.getByTestId('where')).toHaveText('/?owner=others&q=sync&source=plaud');
  expect(asked[0]).toBe('?owner=others');
  await expect.poll(() => asked.at(-1)).toBe('?q=sync&source=plaud&owner=others');
});

test('list: each summary kind renders its own pill style, failed is danger-tinted', async ({
  mount,
  page,
}) => {
  const kinds: [string, string][] = [
    ['has', 'Meeting · edited'],
    ['running', 'Detecting type'],
    ['failed', 'Failed'],
    ['none', 'Too short'],
    ['none', 'None'],
  ];
  const rows = kinds.map(([kind, label], i) => ({
    ...golden.rows[0],
    id: `3f2b9c4e-8a1d-4f6b-9e2a-7c5d1b0a4e8${i}`,
    title: `Pill ${i}`,
    summary: { kind, label },
  }));
  await serveList(page, [rows]);
  const component = await mount(<RecordingsStory />);

  const pill = (i: number) =>
    component
      .getByRole('row')
      .filter({ hasText: `Pill ${i}` })
      .getByRole('cell')
      .nth(5)
      .locator('> span > span');
  await expect(pill(0)).toHaveClass(/bg-ok-soft/);
  await expect(pill(0).locator('svg')).toHaveCount(1);
  await expect(pill(1)).toHaveClass(/bg-info-soft/);
  await expect(pill(2)).toHaveClass(/bg-danger-soft/);
  await expect(pill(2)).toHaveClass(/text-danger/);
  await expect(pill(3)).toHaveClass(/border-edge-strong/);
  await expect(pill(4)).not.toHaveClass(/rounded-full/);
});
