import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import type { RecordingPage } from '../../../api/recordingsTypes';
import { ShellProbeStory } from './ShellProbe';
import { goldenFile, type GoldenName } from './goldens';
import { testIds } from './testIds';

function readGolden(name: GoldenName): RecordingPage {
  return JSON.parse(
    readFileSync(new URL(`../../../../../contracts/${goldenFile(name)}`, import.meta.url), 'utf8'),
  ) as RecordingPage;
}

const done = readGolden('speakers');
const running = readGolden('identifying');
// The probe's Merged button reports the second row as merged away.
const mergedAway = done.speakers.rows[1].id;
const unmergePath = `**/api/recordings/${done.id}/speakers/${mergedAway}/unmerge`;

// The toast's own timer must run on Playwright's clock, so install it before the page mounts anything.
async function showToast(mount: Parameters<Parameters<typeof test>[2]>[0]['mount'], page: Page) {
  await page.clock.install();
  const component = await mount(<ShellProbeStory recording={done} next={running} />);
  await component.getByRole('button', { name: 'Merged', exact: true }).click();
  const toast = component.getByTestId(testIds.undoMergeToast);
  await expect(toast).toBeVisible();
  return { component, toast };
}

test('Undo_Within10Seconds_ShouldPostUnmergeAndApply', async ({ mount, page }) => {
  let posts = 0;
  await page.route(unmergePath, (r) => {
    posts += 1;
    return r.fulfill({ json: running });
  });
  const { component, toast } = await showToast(mount, page);
  await expect(component.getByTestId('probe-state')).toHaveText('done');

  await page.clock.fastForward(9_000);
  await expect(toast).toBeVisible();
  await toast.getByRole('button', { name: 'Undo' }).click();

  await expect(component.getByTestId('probe-state')).toHaveText('running');
  await expect(toast).toHaveCount(0);
  expect(posts).toBe(1);
});

test('Undo_After10Seconds_ShouldLeaveAndCallOnDone', async ({ mount, page }) => {
  let posts = 0;
  await page.route(unmergePath, (r) => {
    posts += 1;
    return r.fulfill({ json: running });
  });
  const { toast } = await showToast(mount, page);

  await page.clock.fastForward(10_001);

  await expect(toast).toHaveCount(0);
  expect(posts).toBe(0);
});

test('Undo_WhenUnmergeFails_ShouldSayItCouldNotUndo', async ({ mount, page }) => {
  await page.route(unmergePath, (r) =>
    r.fulfill({ status: 409, json: { error: 'speakers_busy' } }),
  );
  const { component, toast } = await showToast(mount, page);

  await toast.getByRole('button', { name: 'Undo' }).click();

  await expect(toast).toContainText('Couldn’t undo the merge');
  await expect(toast).not.toContainText('speakers_busy');
  await expect(component.getByTestId('probe-state')).toHaveText('done');
  // It waits to be read, then goes when dismissed.
  await page.clock.fastForward(30_000);
  await expect(toast).toBeVisible();
  await toast.getByRole('button', { name: 'Dismiss' }).click();
  await expect(toast).toHaveCount(0);
});

test('Toast_ShouldBeAnnouncedToScreenReaders', async ({ mount, page }) => {
  const { toast } = await showToast(mount, page);
  await expect(toast).toHaveAttribute('role', 'status');
  await expect(toast).toHaveAttribute('aria-live', 'polite');
});

test('Undo_AfterAFailedUndoAndAnotherMerge_ShouldStartFresh', async ({ mount, page }) => {
  await page.route(unmergePath, (r) =>
    r.fulfill({ status: 409, json: { error: 'speakers_busy' } }),
  );
  const { component, toast } = await showToast(mount, page);
  await toast.getByRole('button', { name: 'Undo' }).click();
  await expect(toast).toContainText('Couldn’t undo the merge');

  // Another speaker is merged: the same toast gets a new speaker.
  await component.getByRole('button', { name: 'Merged again' }).click();

  await expect(toast).toHaveAttribute('data-speaker-id', done.speakers.rows[2].id);
  await expect(toast).not.toContainText('Couldn’t undo');
  await expect(toast.getByRole('button', { name: 'Undo' })).toBeEnabled();
  await page.clock.fastForward(10_001);
  await expect(toast).toHaveCount(0);
});

test('Undo_WhileTheUndoIsInFlight_ShouldNotLeaveWhenTenSecondsPass', async ({ mount, page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(unmergePath, async (r) => {
    await held;
    await r.fulfill({ json: running });
  });
  const { component, toast } = await showToast(mount, page);
  await toast.getByRole('button', { name: 'Undo' }).click();
  await expect(toast.getByRole('button', { name: 'Undo' })).toBeDisabled();

  await page.clock.fastForward(15_000);
  await expect(toast).toBeVisible();
  release();

  await expect(component.getByTestId('probe-state')).toHaveText('running');
  await expect(toast).toHaveCount(0);
});
