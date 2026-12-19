import { expect, test } from '@playwright/experimental-ct-react';
import type { LiveEvent } from '@scribeworks/core';
import type { Page } from 'playwright';
import { pushLive } from '../test-support/live';
import { RecordingPageStory } from './RecordingPageStory';
import { readFileSync } from 'node:fs';
import type { RecordingPage } from '../api/recordingsTypes';
import type { CleanupView } from '../api/cleanupTypes';
import { cleanupTestIds } from './recording/cleanup/testIds';
import { summaryTestIds } from './recording/summary/testIds';

const golden = JSON.parse(
  readFileSync(
    new URL('../../../contracts/recordings/recording-page.json', import.meta.url),
    'utf8',
  ),
) as RecordingPage;

const id = golden.id;
const route = { hooksConfig: { route: `/recordings/${id}` } };

// A valid, silent WAV (10 s, 8 kHz, 8-bit mono), so the player's <audio> loads instead of erroring.
function silentWav(seconds = 10): Buffer {
  const data = Buffer.alloc(seconds * 8000, 128);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(8000, 24);
  header.writeUInt32LE(8000, 28);
  header.writeUInt16LE(1, 32);
  header.writeUInt16LE(8, 34);
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

// The audio URL is answered at the test boundary, so no spec depends on an unrouted URL. A spec that wants the audio
// to fail routes it again.
async function routeAudio(page: Page, seconds = 10) {
  const wav = silentWav(seconds);
  await page.route(`**/api/recordings/${id}/audio**`, (r) => {
    // A browser can only seek a source that answers byte ranges.
    const range = /bytes=(\d+)-(\d*)/.exec(r.request().headers()['range'] ?? '');
    if (!range) return r.fulfill({ body: wav, contentType: 'audio/wav' });
    const start = Number(range[1]);
    const end = range[2] ? Math.min(Number(range[2]), wav.length - 1) : wav.length - 1;
    return r.fulfill({
      status: 206,
      body: wav.subarray(start, end + 1),
      headers: {
        'Content-Type': 'audio/wav',
        'Accept-Ranges': 'bytes',
        'Content-Range': `bytes ${start}-${end}/${wav.length}`,
      },
    });
  });
}

test.beforeEach(async ({ page }) => routeAudio(page));

for (const scheme of ['light', 'dark'] as const) {
  test(`recording: transcript from golden (${scheme})`, async ({ mount, page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.route(`**/api/recordings/${id}`, (r) => r.fulfill({ json: golden }));
    const component = await mount(<RecordingPageStory />, route);

    await expect(component.getByRole('heading', { name: golden.title })).toBeVisible();
    await expect(component.getByText(golden.segments[0].text)).toBeVisible();
    await expect(component.getByLabel('Details')).toContainText(golden.engine);
    await expect(component).toHaveScreenshot(`recording-${scheme}.png`);
  });
}

test('RecordingPage: summary card sits above the transcript', async ({ mount, page }) => {
  const ready = JSON.parse(
    readFileSync(
      new URL('../../../contracts/summaries/summary-card-ready.json', import.meta.url),
      'utf8',
    ),
  ) as RecordingPage['summary'];
  await page.route(`**/api/recordings/${id}`, (r) =>
    r.fulfill({ json: { ...golden, summary: ready } }),
  );
  const component = await mount(<RecordingPageStory />, route);

  const card = component.getByTestId(summaryTestIds.card);
  const transcript = component.getByRole('region', { name: 'Transcript' });
  await expect(card).toBeVisible();
  for (const piece of ['header', 'body', 'stateView'] as const) {
    await expect(card.getByTestId(summaryTestIds[piece])).toBeAttached();
  }
  await expect(component.getByTestId(summaryTestIds.details)).toBeAttached();
  const cardBox = await card.boundingBox();
  const transcriptBox = await transcript.boundingBox();
  expect(cardBox!.y + cardBox!.height).toBeLessThanOrEqual(transcriptBox!.y);
});

test('DetailsPanel_LockScreen_ShowsTag', async ({ mount, page }) => {
  await page.route(`**/api/recordings/${id}`, (r) =>
    r.fulfill({ json: { ...golden, startedFromLockScreen: true } }),
  );
  const component = await mount(<RecordingPageStory />, route);

  await expect(component.getByLabel('Details').getByTestId('lock-screen-tag')).toHaveText(
    'Lock screen',
  );
});

test('DetailsPanel_App_NoTag', async ({ mount, page }) => {
  await page.route(`**/api/recordings/${id}`, (r) =>
    r.fulfill({ json: { ...golden, startedFromLockScreen: false } }),
  );
  const component = await mount(<RecordingPageStory />, route);

  await expect(component.getByLabel('Details')).toContainText(golden.sourceLabel);
  await expect(component.getByTestId('lock-screen-tag')).toHaveCount(0);
});

test('RecordingPage_Header_LockScreen_ShowsTag', async ({ mount, page }) => {
  await page.route(`**/api/recordings/${id}`, (r) =>
    r.fulfill({ json: { ...golden, startedFromLockScreen: true } }),
  );
  const component = await mount(<RecordingPageStory />, route);

  const header = component.locator('p', { hasText: golden.sourceLabel }).first();
  await expect(header.getByTestId('lock-screen-tag')).toHaveText('Lock screen');
});

test('recording: details show Copied and Transcribed only when present', async ({
  mount,
  page,
}) => {
  await page.route(`**/api/recordings/${id}`, (r) => r.fulfill({ json: golden }));
  const component = await mount(<RecordingPageStory />, route);
  const details = component.getByLabel('Details');
  await expect(details).toContainText('Copied');
  await expect(details).toContainText(golden.copiedLabel!);
  await expect(details).toContainText('Transcribed');
  await expect(details).toContainText(golden.transcribedLabel!);
});

test('recording: details omit Copied and Transcribed when absent', async ({ mount, page }) => {
  const bare = { ...golden, copiedLabel: null, transcribedLabel: null };
  await page.route(`**/api/recordings/${id}`, (r) => r.fulfill({ json: bare }));
  const component = await mount(<RecordingPageStory />, route);
  const details = component.getByLabel('Details');
  await expect(details).toContainText('Uploaded');
  await expect(details).not.toContainText('Copied');
  await expect(details).not.toContainText('Transcribed');
});

test('recording: click line seeks audio', async ({ mount, page }) => {
  await page.route(`**/api/recordings/${id}`, (r) => r.fulfill({ json: golden }));
  const component = await mount(<RecordingPageStory />, route);

  await component.getByText(golden.segments[1].text).click();

  const time = await component.locator('audio').evaluate((a: HTMLAudioElement) => a.currentTime);
  expect(time).toBeCloseTo(golden.segments[1].startMs / 1000, 1);
  await expect(component.locator('li[aria-current="true"]')).toContainText(golden.segments[1].text);
});

test('recording: find steps through matches', async ({ mount, page }) => {
  await page.route(`**/api/recordings/${id}`, (r) => r.fulfill({ json: golden }));
  const component = await mount(<RecordingPageStory />, route);
  const word = 'the';
  const total = golden.segments.reduce(
    (n, s) => n + s.text.toLowerCase().split(word).length - 1,
    0,
  );

  await component.getByLabel('Find in transcript').fill(word);
  await expect(component.getByText(`1 of ${total}`)).toBeVisible();
  await component.getByRole('button', { name: 'Next match' }).click();
  await expect(component.getByText(`2 of ${total}`)).toBeVisible();
  await expect(component.locator('mark[data-active="true"]')).toHaveCount(1);
});

const cleanedGolden = {
  ...golden,
  cleanup: JSON.parse(
    readFileSync(new URL('../../../contracts/cleanup/cleanup-ready.json', import.meta.url), 'utf8'),
  ) as CleanupView,
};

test('recording: find matches raw text in the raw view', async ({ mount, page }) => {
  await page.route(`**/api/recordings/${id}`, (r) => r.fulfill({ json: cleanedGolden }));
  const component = await mount(<RecordingPageStory />, {
    hooksConfig: { route: `/recordings/${id}?view=raw` },
  });

  await component.getByLabel('Find in transcript').fill('roadmap');

  await expect(component.getByText('1 of 1')).toBeVisible();
  await expect(component.locator('mark[data-active="true"]')).toHaveText('roadmap');
  await expect(component.getByTestId(cleanupTestIds.transcript)).toHaveCount(0);
});

test('recording: a ready clean-up opens in the clean view', async ({ mount, page }) => {
  await page.route(`**/api/recordings/${id}`, (r) => r.fulfill({ json: cleanedGolden }));
  const component = await mount(<RecordingPageStory />, route);

  await expect(component.getByTestId(cleanupTestIds.transcript)).toHaveCount(1);
  await expect(component.getByTestId(cleanupTestIds.viewSwitch)).toHaveCount(1);
  await expect(component.getByText(golden.segments[0].text)).toHaveCount(0);
});

test('recording: no clean or changes tab when no model is set up', async ({ mount, page }) => {
  const notSetUp = JSON.parse(
    readFileSync(
      new URL('../../../contracts/cleanup/cleanup-not-set-up.json', import.meta.url),
      'utf8',
    ),
  ) as CleanupView;
  await page.route(`**/api/recordings/${id}`, (r) =>
    r.fulfill({ json: { ...golden, cleanup: notSetUp } }),
  );
  const component = await mount(<RecordingPageStory />, route);

  await expect(component.getByTestId(cleanupTestIds.banner)).toHaveCount(1);
  await expect(component.getByTestId(cleanupTestIds.viewSwitch)).toHaveCount(0);
  await expect(component.getByText(golden.segments[0].text)).toBeVisible();
});

test('recording: rename saves', async ({ mount, page }) => {
  await page.route(`**/api/recordings/${id}`, (r) =>
    r.request().method() === 'PATCH'
      ? r.fulfill({ json: { ...golden, title: 'Roadmap sync' } })
      : r.fulfill({ json: golden }),
  );
  const component = await mount(<RecordingPageStory />, route);

  await component.getByRole('button', { name: 'Rename' }).click();
  await component.getByLabel('Title').fill('Roadmap sync');
  const request = page.waitForRequest((r) => r.method() === 'PATCH');
  await component.getByRole('button', { name: 'Save' }).click();

  expect((await request).postDataJSON()).toEqual({ title: 'Roadmap sync' });
  await expect(component.getByRole('heading', { name: 'Roadmap sync' })).toBeVisible();
});

test('recording: rename failure keeps old title', async ({ mount, page }) => {
  await page.route(`**/api/recordings/${id}`, (r) =>
    r.request().method() === 'PATCH'
      ? r.fulfill({ status: 400, json: { error: 'Title is required' } })
      : r.fulfill({ json: golden }),
  );
  const component = await mount(<RecordingPageStory />, route);

  await component.getByRole('button', { name: 'Rename' }).click();
  await component.getByLabel('Title').fill('x');
  await component.getByRole('button', { name: 'Save' }).click();

  await expect(component.getByRole('alert')).toHaveText('Title is required');
  await component.getByRole('button', { name: 'Cancel' }).click();
  await expect(component.getByRole('heading', { name: golden.title })).toBeVisible();
});

test('recording: download menu links', async ({ mount, page }) => {
  await page.route(`**/api/recordings/${id}`, (r) => r.fulfill({ json: golden }));
  const component = await mount(<RecordingPageStory />, route);

  await component.getByRole('button', { name: /Download/ }).click();

  await expect(component.getByRole('menuitem', { name: 'Audio' })).toHaveAttribute(
    'href',
    `/api/recordings/${id}/audio?download=1`,
  );
  // Not cleaned up yet, so only the raw transcript is offered, and raw has no .md (C-CL5).
  for (const format of ['txt', 'srt', 'vtt']) {
    await expect(component.getByRole('menuitem', { name: `Raw .${format}` })).toHaveAttribute(
      'href',
      `/api/recordings/${id}/transcript?format=${format}`,
    );
  }
});

test('recording: delete asks then returns to list', async ({ mount, page }) => {
  let deleted = false;
  await page.route(`**/api/recordings/${id}`, (r) => {
    if (r.request().method() === 'DELETE') {
      deleted = true;
      return r.fulfill({ status: 204 });
    }
    return r.fulfill({ json: golden });
  });
  const component = await mount(<RecordingPageStory />, route);

  await component.getByRole('button', { name: 'Delete recording' }).click();
  expect(deleted).toBe(false);
  await component.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();

  await expect(component.getByText('Recordings list')).toBeVisible();
  expect(deleted).toBe(true);
});

test('recording: no audio shows kept on phone', async ({ mount, page }) => {
  await page.route(`**/api/recordings/${id}`, (r) =>
    r.fulfill({ json: { ...golden, audioUrl: null, audioLabel: null } }),
  );
  const component = await mount(<RecordingPageStory />, route);

  await expect(component.getByText('Audio kept on the phone').first()).toBeVisible();
  await expect(component.locator('audio')).toHaveCount(0);
});

test('recording: not found shows no access', async ({ mount, page }) => {
  await page.route(`**/api/recordings/${id}`, (r) =>
    r.fulfill({ status: 404, json: { error: 'Not found' } }),
  );
  const component = await mount(<RecordingPageStory />, route);

  await expect(component.getByText("You don't have access to this recording")).toBeVisible();
  await expect(component.getByRole('link', { name: 'Back to Recordings' })).toHaveAttribute(
    'href',
    '/',
  );
});

test('recording: chosen speed survives a source reload', async ({ mount, page }) => {
  await page.route(`**/api/recordings/${id}`, (r) => r.fulfill({ json: golden }));
  const component = await mount(<RecordingPageStory />, route);

  await component.getByRole('button', { name: 'Playback speed' }).click();
  await expect(component.getByRole('button', { name: 'Playback speed' })).toHaveText('1.5x');
  const rate = await component.locator('audio').evaluate(async (a: HTMLAudioElement) => {
    a.dispatchEvent(new Event('loadedmetadata'));
    a.playbackRate = 1;
    a.dispatchEvent(new Event('loadedmetadata'));
    return a.playbackRate;
  });
  expect(rate).toBe(1.5);
});

// Serves the recording with each answer in turn (the last repeats), and counts the GETs. A number is an error status.
async function serveRecording(page: Page, answers: (RecordingPage | number)[]) {
  const served = { count: 0 };
  await page.route(`**/api/recordings/${id}`, (r) => {
    if (r.request().method() !== 'GET') return r.fallback();
    const answer = answers[Math.min(served.count, answers.length - 1)];
    served.count += 1;
    return typeof answer === 'number'
      ? r.fulfill({ status: answer, json: { error: 'Server error' } })
      : r.fulfill({ json: answer });
  });
  return served;
}

// Delivers a live event, then waits for a frame so React has rendered it (and run its effects) before the next push.
async function pushAndRender(page: Page, event: LiveEvent) {
  await pushLive(page, event);
  await page.evaluate(
    () => new Promise<void>((done) => requestAnimationFrame(() => setTimeout(done, 0))),
  );
}

// Pushes a change to this recording as a marker and waits for its GET to be answered, so every request caused by the
// pushes before it has been counted.
async function pushMarker(page: Page) {
  const marker = page.waitForRequest(
    (r) => r.method() === 'GET' && r.url().endsWith(`/api/recordings/${id}`),
  );
  await pushLive(page, { type: 'recordingChanged', recordingId: id });
  await (await marker).response();
}

const otherId = '3f2b9c4e-8a1d-4f6b-9e2a-7c5d1b0a4e83';
const noAudio: RecordingPage = { ...golden, audioUrl: null, audioLabel: null };

test('RecordingPage_WhenItsAudioArrives_ShouldShowThePlayer', async ({ mount, page }) => {
  const served = await serveRecording(page, [noAudio, golden]);
  const component = await mount(<RecordingPageStory />, route);
  await expect(component.getByText('Audio kept on the phone').first()).toBeVisible();
  await expect(component.locator('audio')).toHaveCount(0);

  await pushLive(page, { type: 'recordingChanged', recordingId: id });

  await expect(component.locator('audio')).toHaveCount(1);
  expect(served.count).toBe(2);
});

test('RecordingPage_WhenAnotherRecordingChanges_ShouldNotReRead', async ({ mount, page }) => {
  const served = await serveRecording(page, [noAudio, golden]);
  const component = await mount(<RecordingPageStory />, route);
  await expect(component.getByRole('heading', { name: golden.title })).toBeVisible();

  await pushAndRender(page, { type: 'recordingChanged', recordingId: otherId });
  await pushMarker(page);
  expect(served.count).toBe(2);

  await pushAndRender(page, { type: 'recordingDeleted', recordingId: otherId });
  await pushMarker(page);
  expect(served.count).toBe(3);

  await expect(component.locator('audio')).toHaveCount(1);
});

test('RecordingPage_WhenReReadFails_ShouldKeepThePage', async ({ mount, page }) => {
  const served = await serveRecording(page, [golden, 500]);
  const component = await mount(<RecordingPageStory />, route);
  await component.getByRole('button', { name: 'Rename' }).click();
  await component.getByLabel('Title').fill('Typed here');

  await pushMarker(page);

  expect(served.count).toBe(2);
  await expect(component.getByRole('alert')).toHaveCount(0);
  await expect(component.getByRole('navigation')).toContainText(golden.title);
  await expect(component.locator('audio')).toHaveCount(1);
  await expect(component.getByLabel('Title')).toHaveValue('Typed here');
});

test('RecordingPage_WhenReReadAnswers404_ShouldShowAccessLost', async ({ mount, page }) => {
  const served = await serveRecording(page, [golden, 404]);
  const component = await mount(<RecordingPageStory />, route);
  await expect(component.getByRole('heading', { name: golden.title })).toBeVisible();

  await pushMarker(page);

  // A 404 after the page was open is S20, not W13.
  await expect(component.getByText('You no longer have access')).toBeVisible();
  expect(served.count).toBe(2);
});

test('RecordingPage_WhenRenameOpenUntouchedAndChangeArrives_ShouldFollowTheNewTitle', async ({
  mount,
  page,
}) => {
  let patched = false;
  await page.route(`**/api/recordings/${id}`, (r) => {
    if (r.request().method() === 'PATCH') patched = true;
    return r.fallback();
  });
  await serveRecording(page, [golden, { ...golden, title: 'Renamed elsewhere' }]);
  const component = await mount(<RecordingPageStory />, route);
  await component.getByRole('button', { name: 'Rename' }).click();

  await pushMarker(page);

  await expect(component.getByLabel('Title')).toHaveValue('Renamed elsewhere');
  await component.getByRole('button', { name: 'Save' }).click();
  await expect(component.getByRole('heading', { name: 'Renamed elsewhere' })).toBeVisible();
  expect(patched).toBe(false);
});

test('RecordingPage_WhenDeletedElsewhere_ShouldGoToTheList', async ({ mount, page }) => {
  await serveRecording(page, [golden]);
  const component = await mount(<RecordingPageStory />, route);
  await expect(component.getByRole('heading', { name: golden.title })).toBeVisible();

  await pushLive(page, { type: 'recordingDeleted', recordingId: id });

  await expect(component.getByText('Recordings list')).toBeVisible();
  // replace: Back leaves the app rather than returning to the deleted recording.
  expect(await page.evaluate(() => window.location.pathname)).toBe('/');
});

test('RecordingPage_WhenRenamingAndChangeArrives_ShouldKeepTheTypedTitle', async ({
  mount,
  page,
}) => {
  const served = await serveRecording(page, [golden, { ...golden, title: 'Renamed elsewhere' }]);
  const component = await mount(<RecordingPageStory />, route);
  await component.getByRole('button', { name: 'Rename' }).click();
  await component.getByLabel('Title').fill('Typed here');

  await pushLive(page, { type: 'recordingChanged', recordingId: id });

  await expect(component.getByRole('navigation')).toContainText('Renamed elsewhere');
  await expect(component.getByLabel('Title')).toHaveValue('Typed here');
  await expect(component.getByLabel('Title')).toBeFocused();
  expect(served.count).toBe(2);
});

const viewerGolden = JSON.parse(
  readFileSync(
    new URL('../../../contracts/recordings/recording-page-viewer.json', import.meta.url),
    'utf8',
  ),
) as RecordingPage;

for (const scheme of ['light', 'dark'] as const) {
  test(`recording: shared as a viewer (${scheme})`, async ({ mount, page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.route(`**/api/recordings/${id}`, (r) =>
      r.fulfill({ json: { ...viewerGolden, id } }),
    );
    const component = await mount(<RecordingPageStory />, route);
    await expect(component.getByText('shared this with you')).toBeVisible();
    await expect(component).toHaveScreenshot(`recording-viewer-${scheme}.png`);
  });

  test(`recording: no access (${scheme})`, async ({ mount, page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.route(`**/api/recordings/${id}`, (r) =>
      r.fulfill({ status: 404, json: { error: 'Not found' } }),
    );
    const component = await mount(<RecordingPageStory />, route);
    await expect(component.getByText("You don't have access to this recording")).toBeVisible();
    await expect(component).toHaveScreenshot(`recording-no-access-${scheme}.png`);
  });
}

test('RecordingPage_WhenOwner_ShouldShowTheSharingLabel', async ({ mount, page }) => {
  await page.route(`**/api/recordings/${id}`, (r) => r.fulfill({ json: golden }));
  const component = await mount(<RecordingPageStory />, route);
  await expect(component.getByText(golden.sharingLabel!)).toBeVisible();
  await expect(component.getByRole('button', { name: 'Delete recording' })).toBeVisible();
  await expect(component.getByLabel('Rename')).toBeVisible();
});

test('RecordingPage_WhenViewer_ShouldShowTheBannerAndNoOwnerActions', async ({ mount, page }) => {
  await page.route(`**/api/recordings/${id}`, (r) => r.fulfill({ json: { ...viewerGolden, id } }));
  const component = await mount(<RecordingPageStory />, route);

  await expect(component.getByText(viewerGolden.ownerName).first()).toBeVisible();
  await expect(component.getByText(viewerGolden.sharedLabel!)).toBeVisible();
  await expect(component.getByLabel('Rename')).toHaveCount(0);
  await expect(component.getByRole('button', { name: 'Delete recording' })).toHaveCount(0);
  await expect(component.getByRole('button', { name: 'Share', exact: true })).toHaveCount(0);
  const details = component.getByLabel('Details');
  await expect(details).toContainText('Owner');
  await expect(details).not.toContainText('Uploaded');
  await expect(details).not.toContainText('Phone');
  await expect(details).not.toContainText('Copied');
});

test('RecordingPage_WhenViewer_ShouldOfferTranscriptsOnly', async ({ mount, page }) => {
  await page.route(`**/api/recordings/${id}`, (r) => r.fulfill({ json: { ...viewerGolden, id } }));
  const component = await mount(<RecordingPageStory />, route);

  await expect(component.getByLabel('Download')).toContainText('Only the owner');
  await component.getByRole('button', { name: /Download transcript/ }).click();
  await expect(component.getByRole('menuitem', { name: 'Audio' })).toHaveCount(0);
  // Not cleaned up yet, so only the raw transcript is offered, and raw has no .md (C-CL5).
  for (const format of ['txt', 'srt', 'vtt']) {
    await expect(component.getByRole('menuitem', { name: `Raw .${format}` })).toHaveAttribute(
      'href',
      `/api/recordings/${id}/transcript?format=${format}`,
    );
  }
  await expect(component.getByRole('menuitem')).toHaveCount(3);
});

test('RecordingPage_WhenViewerDownloadsAndAccessWent_ShouldShowAccessLost', async ({
  mount,
  page,
}) => {
  await serveRecording(page, [{ ...viewerGolden, id }, 404]);
  const component = await mount(<RecordingPageStory />, route);
  await component.getByRole('button', { name: /Download transcript/ }).click();
  await component.getByRole('menuitem', { name: 'Raw .txt' }).click();

  await expect(component.getByText('You no longer have access')).toBeVisible();
  await expect(component.getByRole('link', { name: 'Back to Recordings' })).toBeVisible();
  await expect(component.getByRole('heading', { name: viewerGolden.title })).toBeVisible();
  await expect(component.locator('audio')).toHaveCount(0);
  await expect(component.getByLabel('Transcript', { exact: true })).toHaveCount(0);
  await expect(component.getByLabel('Details')).toHaveCount(0);
});

test('RecordingPage_WhenAudioFailsAndPageReReadAnswers404_ShouldShowAccessLost', async ({
  mount,
  page,
}) => {
  await page.route(`**/api/recordings/${id}/audio**`, (r) => r.fulfill({ status: 404 }));
  await serveRecording(page, [{ ...viewerGolden, id }, 404]);
  const component = await mount(<RecordingPageStory />, route);

  await expect(component.getByText('You no longer have access')).toBeVisible();
});

test('RecordingPage_WhenAudioFailsAndPageReReadAnswers200_ShouldStay', async ({ mount, page }) => {
  await page.route(`**/api/recordings/${id}/audio**`, (r) => r.fulfill({ status: 500 }));
  const served = await serveRecording(page, [{ ...viewerGolden, id }]);
  const component = await mount(<RecordingPageStory />, route);

  await expect.poll(() => served.count).toBe(2);
  await expect(component.getByRole('heading', { name: viewerGolden.title })).toBeVisible();
  await expect(component.getByText('You no longer have access')).toHaveCount(0);
  await expect(component.locator('audio')).toHaveCount(1);
});

test('RecordingPage_WhenViewerRemovesFromList_ShouldPostHideAndGoToOthers', async ({
  mount,
  page,
}) => {
  let hidden = false;
  await page.route(`**/api/recordings/${id}/hide`, (r) => {
    hidden = r.request().method() === 'POST';
    return r.fulfill({ status: 204 });
  });
  await page.route(`**/api/recordings/${id}`, (r) => r.fulfill({ json: { ...viewerGolden, id } }));
  const component = await mount(<RecordingPageStory />, route);

  await component.getByRole('button', { name: 'Remove from my list' }).click();

  await expect(component.getByText('Recordings list ?owner=others')).toBeVisible();
  expect(hidden).toBe(true);
});

test('recording: transcript shows the server time label', async ({ mount, page }) => {
  const view = {
    ...golden,
    segments: golden.segments.map((s, i) => (i === 0 ? { ...s, timeLabel: '07:07:07' } : s)),
  };
  await page.route(`**/api/recordings/${id}`, (r) => r.fulfill({ json: view }));
  const component = await mount(<RecordingPageStory />, route);

  await expect(component.getByText('07:07:07')).toBeVisible();
});

// W10: a link from an agent (?t=<seconds>) opens the page at that moment without playing.
const linked = (t: string) => ({ hooksConfig: { route: `/recordings/${id}?t=${t}` } });
const audioState = (component: { locator: (s: string) => import('playwright').Locator }) =>
  component
    .locator('audio')
    .evaluate((a: HTMLAudioElement) => ({ paused: a.paused, time: a.currentTime }));

test('recording: opens at the linked second without playing', async ({ mount, page }) => {
  await page.route(`**/api/recordings/${id}`, (r) => r.fulfill({ json: golden }));
  const component = await mount(<RecordingPageStory />, linked('9'));

  await expect.poll(async () => (await audioState(component)).time).toBeCloseTo(9, 1);
  expect((await audioState(component)).paused).toBe(true);
});

test('recording: highlights and scrolls to the linked line', async ({ mount, page }) => {
  const long = {
    ...golden,
    durationMs: 800_000,
    segments: Array.from({ length: 80 }, (_, i) => ({
      ...golden.segments[0],
      index: i,
      startMs: i * 10_000,
      endMs: i * 10_000 + 9_000,
      timeLabel: `00:${String(Math.floor(i / 6)).padStart(2, '0')}:${String((i % 6) * 10).padStart(2, '0')}`,
      text: `Line number ${i}`,
    })),
  };
  await page.route(`**/api/recordings/${id}`, (r) => r.fulfill({ json: long }));
  await routeAudio(page, 800);
  const component = await mount(<RecordingPageStory />, linked('605'));

  const line = component.locator('li', { hasText: 'Line number 60' });
  await expect(line).toHaveAttribute('aria-current', 'true');
  await expect(line).toBeInViewport();
});

test('recording: keeps the linked line in view when the layout shifts after mount', async ({
  mount,
  page,
}) => {
  const long = {
    ...golden,
    durationMs: 800_000,
    segments: Array.from({ length: 80 }, (_, i) => ({
      ...golden.segments[0],
      index: i,
      startMs: i * 10_000,
      endMs: i * 10_000 + 9_000,
      timeLabel: `00:${String(Math.floor(i / 6)).padStart(2, '0')}:${String((i % 6) * 10).padStart(2, '0')}`,
      text: `Line number ${i}`,
    })),
  };
  await page.route(`**/api/recordings/${id}`, (r) => r.fulfill({ json: long }));
  await routeAudio(page, 800);
  const component = await mount(<RecordingPageStory />, linked('605'));
  const line = component.locator('li', { hasText: 'Line number 60' });
  await expect(line).toBeInViewport();

  await page.evaluate(() => (window as unknown as { shiftLayout: () => void }).shiftLayout());
  await expect(page.getByTestId('late-content')).toHaveCount(1);
  await expect(line).toBeInViewport();

  // Once the person scrolls, a later shift no longer pulls them back.
  await page.mouse.wheel(0, -300);
  await page.evaluate(() => (window as unknown as { shiftLayout: () => void }).shiftLayout());
  await expect(page.getByTestId('late-content')).toHaveCount(2);
  await expect(line).not.toBeInViewport();
});

test('recording: shows the note until play', async ({ mount, page }) => {
  await page.route(`**/api/recordings/${id}`, (r) => r.fulfill({ json: golden }));
  const component = await mount(<RecordingPageStory />, linked('9'));
  const note = component.getByText(
    'Opened at 00:00:09 from a link. Press play to listen from here.',
  );

  await expect(note).toBeVisible();
  await component.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(note).toHaveCount(0);
  await expect(component.getByText('Click a line to play from there')).toBeVisible();
});

const hint = (component: Awaited<ReturnType<typeof mountPage>>) =>
  component.getByText(/^Click a line to play from there/);
const mountPage = (mount: Parameters<Parameters<typeof test>[2]>[0]['mount']) =>
  mount(<RecordingPageStory />, route);

test('Hint_WhenCanCorrect_EndsWithSelectAWordToCorrectIt', async ({ mount, page }) => {
  await page.route(`**/api/recordings/${id}`, (r) =>
    r.fulfill({ json: { ...golden, canCorrect: true } }),
  );
  const component = await mountPage(mount);

  await expect(hint(component)).toHaveText(
    'Click a line to play from there · select a word to correct it',
  );
});

test('Hint_WhenCorrectWaitsForCleanUp_IsTodaysText', async ({ mount, page }) => {
  await page.route(`**/api/recordings/${id}`, (r) =>
    r.fulfill({
      json: {
        ...golden,
        canCorrect: false,
        correctWaitLabel: "Cleaning up… You can correct lines when it's done.",
      },
    }),
  );
  const component = await mountPage(mount);

  await expect(hint(component)).toHaveText('Click a line to play from there');
  await expect(component.getByText(/^Cleaning up… You can correct/)).toBeVisible();
});

test('Hint_WhenCannotCorrect_IsTodaysText', async ({ mount, page }) => {
  await page.route(`**/api/recordings/${id}`, (r) => r.fulfill({ json: golden }));
  const component = await mountPage(mount);

  await expect(hint(component)).toHaveText('Click a line to play from there');
});

test('Raw_LineClick_StillPlaysAndOpensNoBox', async ({ mount, page }) => {
  await page.route(`**/api/recordings/${id}`, (r) =>
    r.fulfill({ json: { ...golden, canCorrect: true } }),
  );
  await routeAudio(page);
  const component = await mountPage(mount);

  const line = component.locator('li', { hasText: golden.segments[2].text });
  await line.getByText(golden.segments[2].text).click();
  await expect(line).toHaveAttribute('aria-current', 'true');
  await expect(component.getByRole('textbox', { name: 'Correct this line' })).toHaveCount(0);
});

test('Raw_HoverCorrect_OpensTheBoxOnThatLine', async ({ mount, page }) => {
  await page.route(`**/api/recordings/${id}`, (r) =>
    r.fulfill({ json: { ...golden, canCorrect: true } }),
  );
  const component = await mountPage(mount);

  const line = component.locator('li', { hasText: golden.segments[2].text });
  await line.getByText(golden.segments[2].text).hover();
  await line.getByRole('button', { name: 'Correct this line' }).click();

  const box = component.getByRole('textbox', { name: 'Correct this line' });
  await expect(box).toHaveCount(1);
  await expect(box).toHaveValue(golden.segments[2].text);
  await expect(line.getByTestId('line-editor')).toBeVisible();
  await expect(line).not.toHaveAttribute('aria-current', 'true');
});

test('recording: a recording with no audio has no press-play note', async ({ mount, page }) => {
  await page.route(`**/api/recordings/${id}`, (r) =>
    r.fulfill({ json: { ...golden, audioUrl: null, audioLabel: null } }),
  );
  const component = await mount(<RecordingPageStory />, linked('9'));

  await expect(component.getByText('Audio kept on the phone').first()).toBeVisible();
  await expect(component.getByText(/Press play/)).toHaveCount(0);
  await expect(component.getByText('Click a line to play from there')).toBeVisible();
  // The line is still highlighted: only the note about the player is left out.
  await expect(component.locator('li[aria-current="true"]')).toHaveCount(1);
});

test('recording: a new ?t= on the mounted page re-applies the link', async ({ mount, page }) => {
  await page.route(`**/api/recordings/${id}`, (r) => r.fulfill({ json: golden }));
  const component = await mount(<RecordingPageStory />, linked('9'));
  await expect.poll(async () => (await audioState(component)).time).toBeCloseTo(9, 1);
  await component.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(component.getByText(/Opened at/)).toHaveCount(0);
  await component.locator('audio').evaluate((a: HTMLAudioElement) => a.pause());

  await page.evaluate(
    (to) => (window as unknown as { goTo: (to: string) => void }).goTo(to),
    `/recordings/${id}?t=5`,
  );

  await expect(component.getByText('Opened at 00:00:05 from a link.')).toBeVisible();
  await expect.poll(async () => (await audioState(component)).time).toBeCloseTo(5, 1);
  expect((await audioState(component)).paused).toBe(true);
});

for (const bad of ['abc', '-5']) {
  test(`recording: ignores a bad t (${bad})`, async ({ mount, page }) => {
    await page.route(`**/api/recordings/${id}`, (r) => r.fulfill({ json: golden }));
    const component = await mount(<RecordingPageStory />, linked(bad));

    await expect(component.getByText(golden.segments[0].text)).toBeVisible();
    await expect(component.locator('audio')).toHaveCount(1);
    await expect(component.getByText(/Opened at/)).toHaveCount(0);
    await expect(component.locator('li[aria-current="true"]')).toHaveCount(0);
    expect((await audioState(component)).time).toBe(0);
  });
}

test('recording: clamps t past the end', async ({ mount, page }) => {
  const short = { ...golden, durationMs: 10_000 };
  await page.route(`**/api/recordings/${id}`, (r) => r.fulfill({ json: short }));
  const component = await mount(<RecordingPageStory />, linked('99999'));

  await expect(component.getByText('Opened at 00:00:10 from a link.')).toBeVisible();
  await expect.poll(async () => (await audioState(component)).time).toBeCloseTo(10, 0);
  expect((await audioState(component)).paused).toBe(true);
});

test('recording: a click on a line still plays from it', async ({ mount, page }) => {
  await page.route(`**/api/recordings/${id}`, (r) => r.fulfill({ json: golden }));
  const component = await mount(<RecordingPageStory />, linked('9'));
  await expect.poll(async () => (await audioState(component)).time).toBeCloseTo(9, 1);

  await component.getByText(golden.segments[1].text).click();

  await expect.poll(async () => (await audioState(component)).paused).toBe(false);
  await expect(component.getByText(/Opened at/)).toHaveCount(0);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`recording: opened from a link (${scheme})`, async ({ mount, page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.route(`**/api/recordings/${id}`, (r) => r.fulfill({ json: golden }));
    const component = await mount(<RecordingPageStory />, linked('9'));

    await expect(component.getByText(/Opened at 00:00:09/)).toBeVisible();
    await expect.poll(async () => (await audioState(component)).time).toBeCloseTo(9, 1);
    await expect(component).toHaveScreenshot(`recording-linked-${scheme}.png`);
  });
}

const speakersGolden = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL(`../../../contracts/speakers/recording-page-${name}.json`, import.meta.url),
      'utf8',
    ),
  ) as RecordingPage;

test('RecordingPage_WhenOwnerWithSpeakers_ShouldShowCountAndRenameHint', async ({
  mount,
  page,
}) => {
  const view = speakersGolden('many-speakers');
  await page.route(`**/api/recordings/${view.id}`, (r) => r.fulfill({ json: view }));
  const component = await mount(<RecordingPageStory />, {
    hooksConfig: { route: `/recordings/${view.id}` },
  });

  await expect(component.getByText(`${view.speakers.rows.length} speakers`)).toBeVisible();
  await expect(component.getByText('click a name to rename')).toBeVisible();
});

test('RecordingPage_WhenViewerWithSpeakers_ShouldShowCountWithoutRenameHint', async ({
  mount,
  page,
}) => {
  const view = {
    ...speakersGolden('many-speakers'),
    ...viewerGolden,
    speakers: speakersGolden('many-speakers').speakers,
  } as RecordingPage;
  await page.route(`**/api/recordings/${view.id}`, (r) => r.fulfill({ json: view }));
  const component = await mount(<RecordingPageStory />, {
    hooksConfig: { route: `/recordings/${view.id}` },
  });

  await expect(component.getByText(`${view.speakers.rows.length} speakers`)).toBeVisible();
  await expect(component.getByText('click a name to rename')).toHaveCount(0);
});

test('RecordingPage_WhenViewer_ShouldTintTheBannerInfoAndOfferNoSummaryDownloads', async ({
  mount,
  page,
}) => {
  await page.route(`**/api/recordings/${id}`, (r) => r.fulfill({ json: { ...viewerGolden, id } }));
  const component = await mount(<RecordingPageStory />, route);

  const banner = component.getByText('shared this with you').locator('xpath=ancestor::div[1]');
  await expect(banner).toHaveCSS('background-color', 'rgb(228, 237, 246)');
  await expect(component.locator('a[href*="/summary/download"]')).toHaveCount(0);
});

test('RecordingPage_WhenCleaned_ShouldShowThePillInTheMetaLine', async ({ mount, page }) => {
  const cleanup = JSON.parse(
    readFileSync(new URL('../../../contracts/cleanup/cleanup-ready.json', import.meta.url), 'utf8'),
  ) as CleanupView;
  await page.route(`**/api/recordings/${id}`, (r) => r.fulfill({ json: { ...golden, cleanup } }));
  const component = await mount(<RecordingPageStory />, route);

  const pill = component.getByTestId(cleanupTestIds.pill);
  await expect(pill).toBeVisible();
  await expect(pill.locator('xpath=ancestor::p[1]')).toContainText(golden.lengthLabel);
});

// K12: the server goldens, read from src/contracts/recordings.
const serverGolden = (state: string) =>
  JSON.parse(
    readFileSync(
      new URL(`../../../contracts/recordings/recording-page-server-${state}.json`, import.meta.url),
      'utf8',
    ),
  ) as RecordingPage;

test('RecordingPage_NoneTranscription_ShowsTranscriptAndNoServerSlots', async ({ mount, page }) => {
  await page.route(`**/api/recordings/${id}`, (r) => r.fulfill({ json: golden }));
  const component = await mount(<RecordingPageStory />, route);

  await expect(component.getByRole('region', { name: 'Transcript' })).toBeVisible();
  await expect(component.getByText(golden.segments[0].text)).toBeVisible();
  await expect(component.getByTestId('server-transcription-status')).toHaveCount(0);
});

test('RecordingPage_RunningServerTranscription_ReplacesTranscriptWithStatusSlot', async ({
  mount,
  page,
}) => {
  const running = serverGolden('running');
  await page.route(`**/api/recordings/${running.id}`, (r) => r.fulfill({ json: running }));
  const component = await mount(<RecordingPageStory />, {
    hooksConfig: { route: `/recordings/${running.id}` },
  });

  await expect(component.getByRole('heading', { name: running.title })).toBeVisible();
  await expect(component.getByTestId('server-transcription-status')).toBeAttached();
  await expect(component.getByRole('region', { name: 'Transcript' })).toHaveCount(0);
});

test('RecordingPage_DoneServerTranscription_ShowsTranscript', async ({ mount, page }) => {
  const done = serverGolden('done');
  await page.route(`**/api/recordings/${done.id}`, (r) => r.fulfill({ json: done }));
  const component = await mount(<RecordingPageStory />, {
    hooksConfig: { route: `/recordings/${done.id}` },
  });

  await expect(component.getByRole('region', { name: 'Transcript' })).toBeVisible();
  await expect(component.getByTestId('server-transcription-status')).toHaveCount(0);
});
