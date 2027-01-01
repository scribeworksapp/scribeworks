import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import { BackupsSectionStory } from './BackupsSectionStory';

const calls = (page: Page) => page.evaluate(() => (window as unknown as { calls: string[] }).calls);
const READ = 'GET /api/admin/backups';
const RUN = 'POST /api/admin/backups/run';
const RUNNING = 'backups/page-running.json';
const OK = 'backups/page.json';

// A clock that moves only when the spec says so, so a count of reads can't drift.
async function stopClock(page: Page) {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
}

const KINDS = [
  { kind: 'notSetUp', label: 'Not set up', file: 'backups/page-not-set-up.json', canRun: false },
  {
    kind: 'unreadable',
    label: 'Save the settings again',
    file: 'backups/page-unreadable.json',
    canRun: false,
  },
  { kind: 'running', label: 'Backing up now', file: RUNNING, canRun: false },
  { kind: 'ok', label: 'Healthy', file: OK, canRun: true },
  { kind: 'neverRun', label: 'No backups yet', file: OK, canRun: true },
  {
    kind: 'failing',
    label: 'Last backup failed',
    file: 'backups/page-s3-audio-failed.json',
    canRun: true,
  },
  { kind: 'overdue', label: 'Overdue', file: OK, canRun: true },
] as const;

for (const { kind, label, file, canRun } of KINDS) {
  test(`StatusCard_Kind_ShowsTheLabelAndTheButton (${kind})`, async ({ mount }) => {
    const component = await mount(
      <BackupsSectionStory reads={[file]} status={{ kind, label, canRun }} />,
    );

    await expect(component.getByTestId('backups-pill')).toHaveText(label);
    const button = component.getByRole('button', { name: 'Back up now' });
    await expect(button).toBeEnabled({ enabled: canRun });
  });
}

test('BackUpNow_Clicked_PostsOnceAndReadsUntilDone', async ({ mount, page }) => {
  await stopClock(page);
  const component = await mount(<BackupsSectionStory reads={[OK, RUNNING, OK]} />);
  const button = component.getByRole('button', { name: 'Back up now' });
  const pill = component.getByTestId('backups-pill');

  await button.click();
  await expect(pill).toHaveText('Backing up now');
  await expect(button).toBeDisabled();
  await page.clock.runFor(3000);
  await expect.poll(() => calls(page)).toHaveLength(3);
  await page.clock.runFor(3000);
  await expect(pill).toHaveText('Healthy');
  await page.clock.runFor(30_000);

  expect(await calls(page)).toEqual([READ, RUN, READ, READ]);
});

test('BackUpNow_Refused_ShowsTheMessage', async ({ mount, page }) => {
  const component = await mount(
    <BackupsSectionStory routes={{ [RUN]: { status: 409, file: 'backups/error-busy.json' } }} />,
  );

  await component.getByRole('button', { name: 'Back up now' }).click();

  await expect(component.getByTestId('backups-status').getByRole('alert')).toHaveText(
    'A backup is already running.',
  );
  await expect(component.getByRole('button', { name: 'Back up now' })).toBeEnabled();
  // A 409 reads the page again.
  await expect.poll(() => calls(page)).toEqual([READ, RUN, READ]);
});

test('Running_PageLeft_StopsReading', async ({ mount, page }) => {
  await stopClock(page);
  const component = await mount(<BackupsSectionStory reads={[RUNNING]} />);
  await expect(component.getByTestId('backups-pill')).toHaveText('Backing up now');
  await page.clock.runFor(3000);
  await expect.poll(() => calls(page)).toHaveLength(2);

  await component.unmount();
  await page.clock.runFor(30_000);

  expect(await calls(page)).toHaveLength(2);
});

test('Running_ReReadFails_KeepsThePageAndTriesAgain', async ({ mount, page }) => {
  await stopClock(page);
  const component = await mount(<BackupsSectionStory reads={[RUNNING, { status: 500 }, OK]} />);
  const pill = component.getByTestId('backups-pill');
  await expect(pill).toHaveText('Backing up now');

  await page.clock.runFor(3000);
  await expect.poll(() => calls(page)).toHaveLength(2);
  await expect(pill).toHaveText('Backing up now');
  await expect(component.getByRole('alert')).toHaveCount(0);
  await page.clock.runFor(3000);

  await expect(pill).toHaveText('Healthy');
});

test('Running_SlowReadAnswersLate_IsDropped', async ({ mount, page }) => {
  await stopClock(page);
  const component = await mount(
    <BackupsSectionStory reads={[RUNNING, RUNNING, OK]} holdRead={1} />,
  );
  const pill = component.getByTestId('backups-pill');
  await expect(pill).toHaveText('Backing up now');
  await page.clock.runFor(3000);
  await expect.poll(() => calls(page)).toHaveLength(2);
  await page.clock.runFor(3000);
  await expect(pill).toHaveText('Healthy');

  await page.evaluate(() => (window as unknown as { release: () => void }).release());
  // Nothing on the page says a dropped answer arrived, so give it real time to.
  await page.waitForTimeout(300);

  // Read once: a retrying assertion would also pass if the late answer had replaced the page.
  expect(await pill.textContent()).toBe('Healthy');
});

test('History_NoRuns_SaysSo', async ({ mount }) => {
  const component = await mount(<BackupsSectionStory reads={['backups/page-not-set-up.json']} />);

  const history = component.getByTestId('backups-history');
  await expect(history.getByText('No backups yet.')).toBeVisible();
  await expect(history.getByRole('table')).toHaveCount(0);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('BackupsSection_Narrow_NeverScrollsSideways', async ({ mount, page }) => {
    const component = await mount(<BackupsSectionStory />);
    const status = component.getByTestId('backups-status');

    const text = await status.getByText('Last backup 1 Jan', { exact: false }).boundingBox();
    const button = await status.getByRole('button', { name: 'Back up now' }).boundingBox();
    expect(button!.y).toBeGreaterThanOrEqual(text!.y + text!.height);
    const scroll = component.getByTestId('backups-history-scroll');
    expect(await scroll.evaluate((box) => box.scrollWidth > box.clientWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
  });
});

test('BackupsSection_Loads_ShowsTheStatus', async ({ mount, page }) => {
  const component = await mount(<BackupsSectionStory />);

  await expect(component.getByRole('heading', { name: 'Backups', exact: true })).toBeVisible();
  await expect(
    component.getByText("Encrypted copies of this server's data, kept somewhere else."),
  ).toBeVisible();
  await expect(component.getByText('Healthy', { exact: true })).toBeVisible();
  await expect(
    component.getByText('Last backup 1 Jan 2027, 02:00 UTC. Next one 2 Jan 2027, 02:00 UTC.', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(component.getByRole('alert')).toHaveCount(0);
  expect(await calls(page)).toEqual(['GET /api/admin/backups']);
});

test('BackupsSection_ReadFails_ShowsTheError', async ({ mount }) => {
  const component = await mount(
    <BackupsSectionStory routes={{ 'GET /api/admin/backups': { status: 500 } }} />,
  );

  await expect(component.getByRole('alert')).toHaveText("Couldn't load this. Try again.");
  await expect(component.getByTestId('backups-status')).toHaveCount(0);
});
