import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/experimental-ct-react';
import type { Page, Route } from 'playwright';
import type { ChunkResult, VoiceProfilePage } from '../../../api/voiceProfileTypes';
import { ReadStory } from './read/ReadStory';

const golden = <T,>(name: string) =>
  JSON.parse(
    readFileSync(
      new URL(`../../../../../contracts/voice-profiles/${name}.json`, import.meta.url),
      'utf8',
    ),
  ) as T;

const accepted = golden<ChunkResult>('chunk-result-accepted');
const rejected = golden<ChunkResult>('chunk-result-rejected');
const ready = golden<VoiceProfilePage>('voice-profile-page-ready');

type Sent = { step: number; consentId: string | null; body: string; type: string | undefined };
type Handler = (route: Route, sent: Sent, count: number) => Promise<void>;

// Serves the chunk and create endpoints. Every chunk request is recorded before it is answered.
async function serve(
  page: Page,
  options: { chunk?: Handler; create?: Handler } = {},
): Promise<{ sent: Sent[]; created: unknown[] }> {
  const sent: Sent[] = [];
  const created: unknown[] = [];
  await page.route(/\/api\/voice-profile\/chunks/, async (route) => {
    const url = new URL(route.request().url());
    const entry: Sent = {
      step: Number(url.searchParams.get('step')),
      consentId: url.searchParams.get('consentId'),
      body: route.request().postDataBuffer()?.toString() ?? '',
      type: route.request().headers()['content-type'],
    };
    sent.push(entry);
    if (options.chunk) await options.chunk(route, entry, sent.length);
    else await route.fulfill({ json: { ...accepted, step: entry.step } });
  });
  await page.route(/\/api\/voice-profile$/, async (route) => {
    created.push(route.request().postDataJSON());
    if (options.create) await options.create(route, sent[sent.length - 1], created.length);
    else await route.fulfill({ json: ready });
  });
  return { sent, created };
}

// Waits for the microphone, then lets the 12 s of the part pass.
async function readPart(page: Page) {
  await expect(page.getByText('Listening', { exact: true })).toBeVisible();
  await page.clock.runFor(12_000);
}

const calls = (page: Page) => page.getByTestId('read-story-calls');
const alert = (page: Page) => page.getByRole('alert');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function readAllParts(page: Page) {
  for (const part of [1, 2, 3]) {
    await readPart(page);
    if (part < 3) await expect(page.getByText(`Part ${part} kept · 9 s`)).toBeVisible();
  }
}

test.beforeEach(async ({ page }) => {
  await page.clock.install();
});

test('Read_ThreeAcceptedParts_ShouldCreateTheProfileAndCallOnDone', async ({ mount, page }) => {
  const { sent, created } = await serve(page);
  await mount(<ReadStory panel="read" />);

  await readAllParts(page);

  await expect(calls(page)).toContainText('onDone ready');
  expect(sent.map((s) => s.step)).toEqual([1, 2, 3]);
  expect(sent.every((s) => s.consentId === 'consent-1')).toBe(true);
  expect(sent.map((s) => s.body)).toEqual(['take-1', 'take-2', 'take-3']);
  expect(sent.every((s) => s.type === 'audio/webm')).toBe(true);
  expect(created).toEqual([{ consentId: 'consent-1' }]);
});

test('Read_RejectedPart_ShouldShowItsReasonAndReadTheSameStepAgain', async ({ mount, page }) => {
  const { sent } = await serve(page, {
    chunk: (route, _sent, count) =>
      route.fulfill({ json: count === 1 ? rejected : { ...accepted, step: 1 } }),
  });
  await mount(<ReadStory panel="read" />);

  await readPart(page);

  const warning = page.getByTestId('part-warning');
  await expect(warning).toContainText("Part 1 wasn't kept");
  await expect(warning).toContainText('Too quiet — move closer');
  await expect(page.getByTestId('passage')).toHaveText(ready.passages[0]);

  await button(page, 'Read part 1 again').click();
  await readPart(page);

  await expect(page.getByText('Part 1 kept · 9 s')).toBeVisible();
  await expect(page.getByTestId('part-warning')).toHaveCount(0);
  expect(sent.map((s) => s.step)).toEqual([1, 1]);
});

test('Read_Bar_ShouldFollowTotalSpeechAndMarkTheMinimum', async ({ mount, page }) => {
  await serve(page);
  await mount(<ReadStory panel="read" />);

  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
  await readPart(page);

  const bar = page.getByRole('progressbar', { name: 'Speech so far' });
  await expect(bar).toHaveAttribute('aria-valuenow', '9400');
  await expect(bar).toHaveAttribute('aria-valuemax', '30000');
  await expect(page.getByText('9 of 30 s')).toBeVisible();
  await expect(page.getByTestId('speech-bar')).toHaveAttribute('style', /width: 31\.3\d*%/);
  await expect(page.getByTestId('speech-minimum')).toHaveAttribute('title', '20 s at least');
  await expect(page.getByTestId('speech-minimum')).toHaveAttribute('style', /left: 66\.6+\d*%/);
  await expect(page.getByText('20 s at least', { exact: true })).toBeVisible();
});

test('Read_WhenSendFails_ShouldKeepTheStepAndRetryTheSameAudio', async ({ mount, page }) => {
  const { sent } = await serve(page, {
    chunk: (route, _sent, count) =>
      count === 1 ? route.abort() : route.fulfill({ json: { ...accepted, step: 1 } }),
  });
  await mount(<ReadStory panel="read" />);

  await readPart(page);

  await expect(alert(page)).toContainText("Couldn't send part 1. Check your connection.");
  await expect(page.getByTestId('passage')).toHaveText(ready.passages[0]);
  await button(page, 'Try again').click();

  await expect(page.getByText('Part 1 kept · 9 s')).toBeVisible();
  expect(sent.map((s) => [s.step, s.body])).toEqual([
    [1, 'take-1'],
    [1, 'take-1'],
  ]);
});

test('Read_WhenBadAudio_ShouldAskToReadAgain', async ({ mount, page }) => {
  await serve(page, {
    chunk: (route) => route.fulfill({ status: 400, json: { error: 'bad_audio' } }),
  });
  await mount(<ReadStory panel="read" />);

  await readPart(page);

  await expect(alert(page)).toContainText("We couldn't use that recording. Read part 1 again.");
  await button(page, 'Read part 1 again').click();
  await expect(page.getByText('Listening', { exact: true })).toBeVisible();
});

test('Read_WhenConsentUnknown_ShouldOfferToStartAgain', async ({ mount, page }) => {
  await serve(page, {
    chunk: (route) => route.fulfill({ status: 404, json: { error: 'consent_unknown' } }),
  });
  await mount(<ReadStory panel="read" />);

  await readPart(page);

  await expect(alert(page)).toContainText('This took too long. Start again.');
  await button(page, 'Start again').click();
  await expect(calls(page)).toContainText('onClose');
});

test('Read_WhenSwitchedOff_ShouldSaySo', async ({ mount, page }) => {
  await serve(page, {
    chunk: (route) => route.fulfill({ status: 404, json: { error: 'voice_profiles_off' } }),
  });
  await mount(<ReadStory panel="read" />);

  await readPart(page);

  await expect(alert(page)).toHaveText('Voice profiles were turned off on this server.');
});

test('Read_WhenNotEnoughSpeech_ShouldKeepTheFlowOpenOnPart3', async ({ mount, page }) => {
  await serve(page, {
    create: (route) => route.fulfill({ status: 400, json: { error: 'not_enough_speech' } }),
  });
  await mount(<ReadStory panel="read" />);

  await readAllParts(page);

  await expect(alert(page)).toContainText('Too little speech — read part 3 again');
  await expect(page.getByTestId('read-passage-flow')).toBeVisible();
  await expect(page.getByTestId('passage')).toHaveText(ready.passages[2]);
  await expect(calls(page)).toHaveText('');
  await button(page, 'Read part 3 again').click();
  await expect(page.getByText('Listening', { exact: true })).toBeVisible();
});

test('Read_WhenMicDenied_ShouldSayHowToAllowIt', async ({ mount, page }) => {
  await mount(<ReadStory panel="read" mic="denied" />);

  await expect(alert(page)).toContainText("Allow it in your browser's site settings");
  await expect(button(page, 'Try again')).toBeVisible();
});

test('Read_WhenUnsupported_ShouldSaySo', async ({ mount, page }) => {
  await mount(<ReadStory panel="read" mic="unsupported" />);

  await expect(alert(page)).toHaveText("This browser can't record audio. Try another browser.");
});

test('Read_StopAndReadAgain_ShouldDropTheTake', async ({ mount, page }) => {
  const { sent } = await serve(page);
  await mount(<ReadStory panel="read" />);
  await expect(page.getByText('Listening', { exact: true })).toBeVisible();

  await button(page, 'Stop and read again').click();
  await expect(page.getByText('Listening', { exact: true })).toBeVisible();
  expect(sent).toHaveLength(0);

  await readPart(page);
  await expect(page.getByText('Part 1 kept · 9 s')).toBeVisible();
  expect(sent.map((s) => [s.step, s.body])).toEqual([[1, 'take-2']]);
});

test('Read_Cancel_ShouldCallOnClose', async ({ mount, page }) => {
  await mount(<ReadStory panel="read" />);
  await expect(page.getByText('Listening', { exact: true })).toBeVisible();

  await button(page, 'Cancel').click();

  await expect(calls(page)).toContainText('onClose');
});

test('Read_MicrophonePicker_ShouldListInputsAndStartThePartAgainOnTheOneChosen', async ({
  mount,
  page,
}) => {
  await page.clock.install();
  const { sent } = await serve(page);
  await mount(<ReadStory panel="read" />);

  const picker = page.getByLabel('Microphone', { exact: true });
  await expect(picker).toHaveValue('mic-1');
  await expect(picker.getByRole('option')).toHaveText(['MacBook Pro Microphone', 'USB Microphone']);

  await picker.selectOption('USB Microphone');

  await expect(picker).toHaveValue('mic-2');
  await expect(page.getByTestId('passage')).toHaveText(ready.passages[0]);
  expect(sent).toHaveLength(0);
  await readPart(page);
  await expect(page.getByText('Part 1 kept · 9 s')).toBeVisible();
  expect(sent).toHaveLength(1);
});
