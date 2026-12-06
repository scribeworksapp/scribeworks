import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright';
import type { RecordingPage } from '../../../api/recordingsTypes';
import { ShellProbeStory } from './ShellProbe';
import { goldenFile, goldenRecordingId, type GoldenName } from './goldens';
import { SpeakersStory } from './SpeakersStory';
import { testIds } from './testIds';

function readGolden(name: GoldenName): RecordingPage {
  return JSON.parse(
    readFileSync(new URL(`../../../../../contracts/${goldenFile(name)}`, import.meta.url), 'utf8'),
  ) as RecordingPage;
}

const names: GoldenName[] = [
  'none',
  'speakers',
  'identifying',
  'failed',
  'needs-audio',
  'one-speaker',
  'many-speakers',
];
const route = { hooksConfig: { route: `/recordings/${goldenRecordingId}` } };
const done = readGolden('speakers');
const running = readGolden('identifying');

// Serves the recording with each answer in turn (the last repeats), and counts the GETs. A number is an error status.
async function serveRecording(page: Page, answers: (RecordingPage | number)[]) {
  const served = { count: 0 };
  await page.route(`**/api/recordings/${goldenRecordingId}`, (r) => {
    if (r.request().method() !== 'GET') return r.fallback();
    const answer = answers[Math.min(served.count, answers.length - 1)];
    served.count += 1;
    return typeof answer === 'number'
      ? r.fulfill({ status: answer, json: { error: 'Server error' } })
      : r.fulfill({ json: answer });
  });
  return served;
}

for (const name of names) {
  test(`Page_OnEveryGolden_ShouldRender (${name})`, async ({ mount }) => {
    const golden = readGolden(name);
    const component = await mount(<SpeakersStory golden={name} />, route);

    await expect(component.getByRole('heading', { name: golden.title })).toBeVisible();
    for (const segment of golden.segments) {
      await expect(component.getByText(segment.text)).toBeVisible();
    }
  });
}

test('Page_WhileRunning_ShouldReloadUntilDone', async ({ mount, page }) => {
  const served = await serveRecording(page, [running, running, done]);
  const component = await mount(<SpeakersStory />, route);
  const details = component.getByLabel('Details');
  await expect(component.getByRole('heading', { name: running.title })).toBeVisible();
  await expect(details).not.toContainText(done.speakers.engineLabel!);

  await expect(details).toContainText(done.speakers.engineLabel!, { timeout: 12_000 });
  await expect(details).toContainText(done.speakers.foundLabel!);
  await expect(details).toContainText('Diarization');
  const reads = served.count;
  expect(reads).toBe(3);

  // Done: it stops asking.
  await page.waitForTimeout(3500);
  expect(served.count).toBe(reads);
});

test('Page_WhenReloadFails_ShouldKeepTheLastViewAndTryAgain', async ({ mount, page }) => {
  const served = await serveRecording(page, [running, 500, done]);
  const component = await mount(<SpeakersStory />, route);
  await expect(component.getByRole('heading', { name: running.title })).toBeVisible();

  await expect.poll(() => served.count, { timeout: 12_000 }).toBeGreaterThanOrEqual(2);
  await expect(component.getByRole('alert')).toHaveCount(0);
  await expect(component.getByRole('heading', { name: running.title })).toBeVisible();

  await expect(component.getByLabel('Details')).toContainText(done.speakers.engineLabel!, {
    timeout: 12_000,
  });
});

test('Page_WhenDone_ShouldNameSpeakersInTheDownloadNote', async ({ mount }) => {
  const component = await mount(<SpeakersStory golden="speakers" />, route);
  await expect(component.getByLabel('Download')).toContainText('with speaker names');
});

test('Page_WhenNotDone_ShouldNotClaimSpeakerNames', async ({ mount }) => {
  const component = await mount(<SpeakersStory golden="none" />, route);
  await expect(component.getByLabel('Download')).toBeVisible();
  await expect(component.getByLabel('Download')).not.toContainText('with speaker names');
  await expect(component.getByLabel('Details')).not.toContainText('Diarization');
});

test('Context_OpenNameAndOpenMerge_ShouldMountTheRightDialogWithTheSpeakerId', async ({
  mount,
}) => {
  const component = await mount(<ShellProbeStory recording={done} next={running} />);
  const [first, second] = done.speakers.rows;

  await component.getByRole('button', { name: 'Open name' }).click();
  await expect(component.getByTestId(testIds.nameDialog)).toHaveAttribute(
    'data-speaker-id',
    first.id,
  );
  await expect(component.getByTestId(testIds.mergeDialog)).toHaveCount(0);
  await component.getByTestId(testIds.nameDialog).getByRole('button', { name: 'Cancel' }).click();
  await expect(component.getByTestId(testIds.nameDialog)).toHaveCount(0);

  await component.getByRole('button', { name: 'Open merge' }).click();
  await expect(component.getByTestId(testIds.mergeDialog)).toHaveAttribute(
    'data-speaker-id',
    second.id,
  );
  await expect(component.getByTestId(testIds.nameDialog)).toHaveCount(0);
  await component.getByTestId(testIds.mergeDialog).getByRole('button', { name: 'Cancel' }).click();
  await expect(component.getByTestId(testIds.mergeDialog)).toHaveCount(0);
});

test('Context_Merged_ShouldMountTheUndoToast', async ({ mount, page }) => {
  await page.clock.install();
  const component = await mount(<ShellProbeStory recording={done} next={running} />);

  await component.getByRole('button', { name: 'Merged', exact: true }).click();
  await expect(component.getByTestId(testIds.undoMergeToast)).toHaveAttribute(
    'data-speaker-id',
    done.speakers.rows[1].id,
  );
  await expect(component.getByTestId(testIds.undoMergeToast)).toContainText('Speakers merged');

  await page.clock.fastForward(10_001);
  await expect(component.getByTestId(testIds.undoMergeToast)).toHaveCount(0);
});

test('Context_Apply_ShouldSwapTheView', async ({ mount }) => {
  const component = await mount(<ShellProbeStory recording={done} next={running} />);
  await expect(component.getByTestId('probe-state')).toHaveText('done');

  await component.getByRole('button', { name: 'Apply' }).click();

  await expect(component.getByTestId('probe-state')).toHaveText('running');
});

test('Context_Seek_ShouldCallThePagesSeek', async ({ mount }) => {
  const component = await mount(<ShellProbeStory recording={done} next={running} />);
  await component.getByRole('button', { name: 'Seek' }).click();
  await expect(component.getByTestId('probe-sought')).toHaveText('5000');
});

test('Context_PlayClip_ShouldPlayFromStartAndPauseAtEnd', async ({ mount }) => {
  const component = await mount(<ShellProbeStory recording={done} next={running} />);
  const audio = component.locator('audio');
  // The audio file isn't served, so stand in for play and pause and count them.
  await audio.evaluate((a: HTMLAudioElement) => {
    const calls = { play: 0, pause: 0 };
    Object.assign(a, { calls });
    a.play = () => {
      calls.play += 1;
      return Promise.resolve();
    };
    a.pause = () => {
      calls.pause += 1;
    };
  });
  const calls = () =>
    audio.evaluate((a) => (a as unknown as { calls: { play: number; pause: number } }).calls);

  await component.getByRole('button', { name: 'Play clip' }).click();
  expect(await audio.evaluate((a: HTMLAudioElement) => a.currentTime)).toBeCloseTo(1, 1);
  expect(await calls()).toEqual({ play: 1, pause: 0 });

  await audio.evaluate((a: HTMLAudioElement) => {
    a.currentTime = 1.5;
    a.dispatchEvent(new Event('timeupdate'));
  });
  expect((await calls()).pause).toBe(0);
  await audio.evaluate((a: HTMLAudioElement) => {
    a.currentTime = 2.1;
    a.dispatchEvent(new Event('timeupdate'));
  });
  expect((await calls()).pause).toBe(1);
});

test('Context_CurrentMs_ShouldFollowThePlayer', async ({ mount }) => {
  const component = await mount(<ShellProbeStory recording={done} next={running} />);
  await expect(component.getByTestId('probe-ms')).toHaveText('0');

  await component.locator('audio').evaluate((a: HTMLAudioElement) => {
    a.currentTime = 3.25;
    a.dispatchEvent(new Event('timeupdate'));
  });

  await expect(component.getByTestId('probe-ms')).toHaveText('3250');
});

test('Transcript_ShouldRenderALineCheckboxPerLineAndSpreadLinePropsWithItsSegment', async ({
  mount,
  page: pageOf,
}) => {
  const component = await mount(<SpeakersStory golden="speakers" />, route);
  const [a, b, c] = done.segments;
  await expect(component.getByTestId(testIds.lineCheckbox)).toHaveCount(done.segments.length);
  await expect(component.getByTestId(testIds.lineCheckbox).first()).toHaveAttribute(
    'data-index',
    String(a.index),
  );
  const menu = component.getByTestId(testIds.splitMenu);
  await expect(menu).toHaveCount(0);

  // Right-click.
  await component.getByText(a.text).click({ button: 'right' });
  await expect(menu).toHaveAttribute('data-index', String(a.index));
  await expect(menu).toHaveAttribute('data-via', 'contextmenu');

  // The context-menu key, on a focused line.
  await component.getByText(b.text).focus();
  await pageOf.keyboard.press('ContextMenu');
  await expect(menu).toHaveAttribute('data-index', String(b.index));
  await expect(menu).toHaveAttribute('data-via', 'key');

  // A long press with a finger.
  await component.getByText(c.text).dispatchEvent('pointerdown', { pointerType: 'touch' });
  await expect(menu).toHaveAttribute('data-index', String(c.index), { timeout: 2000 });
  await expect(menu).toHaveAttribute('data-via', 'longpress');
});

test('Transcript_WhenAFingerLiftsEarly_ShouldNotOpenTheMenu', async ({ mount, page }) => {
  const component = await mount(<SpeakersStory golden="speakers" />, route);
  const line = component.getByText(done.segments[0].text);

  await line.dispatchEvent('pointerdown', { pointerType: 'touch' });
  await line.dispatchEvent('pointerup', { pointerType: 'touch' });
  await page.waitForTimeout(700);

  await expect(component.getByTestId(testIds.splitMenu)).toHaveCount(0);
});

test('Transcript_WhenAMouseButtonIsHeld_ShouldNotOpenTheMenu', async ({ mount, page }) => {
  const component = await mount(<SpeakersStory golden="speakers" />, route);
  await component.getByText(done.segments[0].text).dispatchEvent('pointerdown', {
    pointerType: 'mouse',
  });
  await page.waitForTimeout(700);
  await expect(component.getByTestId(testIds.splitMenu)).toHaveCount(0);
});
