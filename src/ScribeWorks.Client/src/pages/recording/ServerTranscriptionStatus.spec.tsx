import { expect, test } from '@playwright/experimental-ct-react';
import { pushLive } from '../../test-support/live';
import { RecordingPageStory } from '../RecordingPageStory';
import { ServerTranscriptionStatusStory } from './ServerTranscriptionStatusStory';
import {
  noneGolden,
  routeFor,
  serveRecording,
  serveRetry,
  serverGolden,
} from './serverTranscriptionTestSupport';

const failed = serverGolden('failed');
const queued = serverGolden('queued');
const running = serverGolden('running');
const retryBody = { model: null };

test('Status_Running_ShowsTheServersLabelAndPercent', async ({ mount, page }) => {
  await serveRecording(page, running.id, running);
  const component = await mount(<RecordingPageStory />, routeFor(running));

  const status = component.getByTestId('server-transcription-status');
  await expect(status).toContainText('Transcribing on the server · 42%');
  await expect(status.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '42');
  await expect(component.getByRole('region', { name: 'Transcript' })).toHaveCount(0);
});

test('Status_RunningWithoutAPercent_ShowsNoNumber', async ({ mount, page }) => {
  const noPercent = {
    ...running,
    transcription: { ...running.transcription, progressPct: null, statusLabel: null },
  };
  await serveRecording(page, running.id, noPercent);
  const component = await mount(<RecordingPageStory />, routeFor(running));

  const status = component.getByTestId('server-transcription-status');
  await expect(status).toContainText('Transcribing on the server');
  await expect(status).not.toContainText('%');
  await expect(status.getByRole('progressbar')).not.toHaveAttribute('aria-valuenow', /.*/);
});

test('Status_Queued_ShowsThePlaceInLineAndTheModelNote', async ({ mount, page }) => {
  await serveRecording(page, queued.id, queued);
  const component = await mount(<RecordingPageStory />, routeFor(queued));

  const status = component.getByTestId('server-transcription-status');
  await expect(status).toContainText('Waiting for the server · 2nd in line');
  await expect(status).toContainText(queued.transcription.modelNote!);
  await expect(status.getByRole('progressbar')).toHaveCount(0);
  await expect(status.getByRole('button')).toHaveCount(0);
});

test('Status_QueuedWithoutALabel_ShowsTheWaitingText', async ({ mount, page }) => {
  const bare = { ...queued, transcription: { ...queued.transcription, statusLabel: null } };
  await serveRecording(page, queued.id, bare);
  const component = await mount(<RecordingPageStory />, routeFor(queued));

  await expect(component.getByTestId('server-transcription-status')).toContainText(
    'Waiting for the server.',
  );
});

test('Status_Done_ShowsTheTranscriptAndTheServerLabel', async ({ mount, page }) => {
  const done = serverGolden('done');
  await serveRecording(page, done.id, done);
  const component = await mount(<RecordingPageStory />, routeFor(done));

  await expect(component.getByRole('region', { name: 'Transcript' })).toBeVisible();
  await expect(component.getByTestId('server-transcription-status')).toHaveCount(0);
  await expect(component.getByTestId('server-where')).toHaveText(done.transcription.whereLabel!);
  await expect(
    component.getByLabel('Details').getByText(done.transcription.modelLabel!),
  ).toBeVisible();
});

test('Status_None_LooksAsItDidAndHasNoServerParts', async ({ mount, page }) => {
  await serveRecording(page, noneGolden.id, noneGolden);
  const component = await mount(<RecordingPageStory />, routeFor(noneGolden));

  await expect(component.getByRole('region', { name: 'Transcript' })).toBeVisible();
  await expect(component.getByTestId('server-where')).toHaveCount(0);
  await expect(component.getByTestId('server-transcription-status')).toHaveCount(0);
  await expect(component.getByLabel('Details').getByText(noneGolden.engine)).toBeVisible();
});

test('Retry_Click_PostsTheRecordingsOwnModelAndShowsQueued', async ({ mount, page }) => {
  const served = await serveRecording(page, failed.id, failed);
  const retry = await serveRetry(
    page,
    failed.id,
    { status: 202, json: queued.transcription },
    true,
  );
  const component = await mount(<RecordingPageStory />, routeFor(failed));
  const status = component.getByTestId('server-transcription-status');
  await expect(status).toContainText(failed.transcription.errorLabel!);

  await status.getByRole('button', { name: 'Try again' }).click();
  await expect(status.getByRole('button', { name: 'Trying again…' })).toBeVisible();
  served.answer(queued);
  retry.release();

  await expect(status).toContainText('Waiting for the server · 2nd in line');
  await expect(status.getByRole('button')).toHaveCount(0);
  await expect(status).toBeFocused();
  expect(retry.sent).toEqual([retryBody]);
});

test('Retry_WhileItRuns_DisablesTheButtonAndSendsOneRequest', async ({ mount, page }) => {
  const served = await serveRecording(page, failed.id, failed);
  const retry = await serveRetry(
    page,
    failed.id,
    { status: 202, json: queued.transcription },
    true,
  );
  const component = await mount(<RecordingPageStory />, routeFor(failed));
  const status = component.getByTestId('server-transcription-status');

  await status.getByRole('button', { name: 'Try again' }).click();
  await expect(status.getByRole('button', { name: 'Trying again…' })).toBeDisabled();
  await status.getByRole('button').click({ force: true });
  served.answer(queued);
  retry.release();

  await expect(status).toContainText('2nd in line');
  expect(retry.sent).toHaveLength(1);
});

test('Retry_AReadBeforeTheAnswerBringsTheFailure_TheAnswerStillShows', async ({ mount, page }) => {
  const served = await serveRecording(page, failed.id, failed);
  const retry = await serveRetry(
    page,
    failed.id,
    { status: 202, json: queued.transcription },
    true,
  );
  const component = await mount(<RecordingPageStory />, routeFor(failed));
  const status = component.getByTestId('server-transcription-status');
  await status.getByRole('button', { name: 'Try again' }).click();
  // The page is read again while the retry is out, and answers with the failure it still has.
  const before = served.count;
  await pushLive(page, { type: 'recordingChanged', recordingId: failed.id });
  await expect.poll(() => served.count).toBeGreaterThan(before);

  // The read after the answer never comes back, so only the answer can put the new state on the page.
  const afterAnswer = served.count;
  served.hold();
  retry.release();

  await expect.poll(() => served.count).toBeGreaterThan(afterAnswer);
  await expect(status).toContainText('2nd in line');
  await expect(status).not.toContainText(failed.transcription.errorLabel!);
});

test('Retry_FailsAgainBeforeThePageSawItRun_ShowsTheNewFailureAndTryAgain', async ({
  mount,
  page,
}) => {
  const again = {
    ...failed,
    transcription: { ...failed.transcription, errorLabel: 'The model ran out of memory.' },
  };
  const served = await serveRecording(page, failed.id, failed);
  await serveRetry(page, failed.id, { status: 202, json: queued.transcription });
  const component = await mount(<RecordingPageStory />, routeFor(failed));
  const status = component.getByTestId('server-transcription-status');
  await expect(status).toContainText(failed.transcription.errorLabel!);
  served.answer(again);

  await status.getByRole('button', { name: 'Try again' }).click();

  await expect(status).toContainText('The model ran out of memory.');
  await expect(status.getByRole('button', { name: 'Try again' })).toBeEnabled();
});

test('Retry_StillOutWhenThePageMovesToAnotherRecording_SaysNothingThere', async ({
  mount,
  page,
}) => {
  const other = {
    ...failed,
    id: '7d2c9b14-3e5f-4a68-8b01-c4d5e6f70819',
    transcription: { ...failed.transcription, errorLabel: 'The audio could not be read.' },
  };
  await serveRecording(page, failed.id, failed);
  await serveRecording(page, other.id, other);
  const retry = await serveRetry(
    page,
    failed.id,
    { status: 409, json: { error: 'transcript_busy' } },
    true,
  );
  const component = await mount(<RecordingPageStory />, routeFor(failed));
  const status = component.getByTestId('server-transcription-status');
  await status.getByRole('button', { name: 'Try again' }).click();
  await expect(status.getByRole('button', { name: 'Trying again…' })).toBeVisible();

  await page.evaluate(
    (to) => (window as unknown as { goTo: (to: string) => void }).goTo(to),
    `/recordings/${other.id}`,
  );
  await expect(status).toContainText('The audio could not be read.');
  await expect(status.getByRole('button', { name: 'Try again' })).toBeEnabled();
  const answered = page.waitForResponse(`**/api/recordings/${failed.id}/transcription`);
  retry.release();
  await (await answered).finished();

  await expect(status.getByRole('alert')).toHaveCount(0);
  await expect(status).toContainText('The audio could not be read.');
});

for (const [code, words] of [
  ['transcript_busy', 'This recording is being worked on right now.'],
  ['no_audio_on_server', 'The server does not have the audio of this recording.'],
  ['server_transcription_off', 'Transcribing on the server is turned off.'],
] as const) {
  test(`Retry_Answers409_${code}_ShowsItsWordsAndKeepsTheFailure`, async ({ mount, page }) => {
    await serveRecording(page, failed.id, failed);
    await serveRetry(page, failed.id, { status: 409, json: { error: code } });
    const component = await mount(<RecordingPageStory />, routeFor(failed));
    const status = component.getByTestId('server-transcription-status');

    await status.getByRole('button', { name: 'Try again' }).click();

    await expect(status.getByRole('alert')).toContainText(words);
    await expect(status.getByRole('alert')).not.toContainText(code);
    await expect(status).toContainText(failed.transcription.errorLabel!);
    await expect(status.getByRole('button', { name: 'Try again' })).toBeEnabled();
  });
}

test('Retry_ServerError_ShowsAReadableMessage', async ({ mount, page }) => {
  await serveRecording(page, failed.id, failed);
  await serveRetry(page, failed.id, { status: 500, json: {} });
  const component = await mount(<RecordingPageStory />, routeFor(failed));
  const status = component.getByTestId('server-transcription-status');

  await status.getByRole('button', { name: 'Try again' }).click();

  await expect(status.getByRole('alert')).toHaveText('That did not work. Try again.');
});

test('Retry_AViewer_SeesNoTryAgain', async ({ mount, page }) => {
  const viewer = {
    ...failed,
    access: 'viewer' as const,
    transcription: { ...failed.transcription, canRetry: false },
  };
  await serveRecording(page, failed.id, viewer);
  const component = await mount(<RecordingPageStory />, routeFor(failed));
  const status = component.getByTestId('server-transcription-status');

  await expect(status).toContainText(failed.transcription.errorLabel!);
  await expect(status).toContainText('The owner can also transcribe it on their phone.');
  await expect(status.getByRole('button')).toHaveCount(0);
});

test('Live_TranscriptionChanged_AsksForOneRead', async ({ mount, page }) => {
  const component = await mount(
    <ServerTranscriptionStatusStory transcription={running.transcription} />,
  );
  const reads = component.getByLabel('Reads asked for');
  await expect(reads).toHaveText('0');

  await pushLive(page, { type: 'transcriptionChanged' });

  await expect(reads).toHaveText('1');
});

test('Status_StateChange_IsAnnouncedPolitelyAndNotOnEveryPercent', async ({ mount, page }) => {
  const at = (pct: number) => ({
    ...running,
    transcription: {
      ...running.transcription,
      progressPct: pct,
      statusLabel: `Transcribing on the server · ${pct}%`,
    },
  });
  const served = await serveRecording(page, running.id, running);
  const component = await mount(<RecordingPageStory />, routeFor(running));
  const live = component.getByTestId('server-transcription-status').getByRole('status');
  await expect(live).toHaveText('Transcribing on the server.');

  served.answer(at(43));
  await pushLive(page, { type: 'recordingChanged', recordingId: running.id });

  await expect(component.getByTestId('server-status-text')).toContainText('43%');
  await expect(live).toHaveText('Transcribing on the server.');

  served.answer({ ...running, transcription: failed.transcription });
  await pushLive(page, { type: 'recordingChanged', recordingId: running.id });

  await expect(live).toHaveText(failed.transcription.errorLabel!);
});

for (const golden of [running, queued, failed]) {
  test(`Status_${golden.transcription.state}_OnA360WideScreen_DoesNotScrollSideways`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    const component = await mount(
      <ServerTranscriptionStatusStory transcription={golden.transcription} />,
    );
    await expect(component).toBeVisible();

    expect(await page.evaluate(() => document.body.scrollWidth)).toBe(360);
  });
}
