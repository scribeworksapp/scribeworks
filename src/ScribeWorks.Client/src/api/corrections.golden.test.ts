import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectMatchesGolden } from '../test-support/goldenShape';
import { stubContract } from '../test-support/stubContract';
import { stubFetch } from '../test-support/stubFetch';
import { ApiError, setOnUnauthorized } from './client';
import { correctionsApi, LineChangedError } from './corrections';
import type { CorrectionResultView, CorrectLineRequest, LineChangedBody } from './correctionsTypes';
import type { RecordingPage } from './recordingsTypes';

const contracts = join(process.cwd(), '../contracts');
const read = (file: string): unknown => JSON.parse(readFileSync(join(contracts, file), 'utf8'));

// Compile-time exact: a key added to or dropped from a type fails the build until its list follows.
const pageKeys: Record<keyof RecordingPage, true> = {
  id: true,
  title: true,
  sourceKind: true,
  sourceLabel: true,
  recordedLabel: true,
  uploadedLabel: true,
  copiedLabel: true,
  transcribedLabel: true,
  lengthLabel: true,
  durationMs: true,
  words: true,
  phoneName: true,
  startedFromLockScreen: true,
  engine: true,
  language: true,
  languages: true,
  audioUrl: true,
  audioLabel: true,
  segments: true,
  speakers: true,
  access: true,
  ownerName: true,
  sharingLabel: true,
  sharedLabel: true,
  canDownloadAudio: true,
  webhooks: true,
  summary: true,
  cleanup: true,
  canCorrect: true,
  correctWaitLabel: true,
  transcription: true,
};
const resultKeys: Record<keyof CorrectionResultView, true> = {
  correctionId: true,
  page: true,
  writeAs: true,
};

const keysOf = (value: unknown) => Object.keys(value as object).sort();

describe('corrections against the C2 goldens', () => {
  let restore = () => {};
  const startUrl = window.location.pathname + window.location.search;
  afterEach(() => {
    // The 401 test sets its own handler and address; put the default handler and the address back.
    setOnUnauthorized((url) => window.location.assign(url));
    window.history.replaceState({}, '', startUrl);
    restore();
    restore = () => {};
    vi.unstubAllGlobals();
  });

  it('the request matches', () => {
    const request: CorrectLineRequest = { view: 'clean', text: 'a', expectedText: 'b' };
    expectMatchesGolden('corrections/correct-request.json', request);
  });

  it('the result and the undo result carry exactly the typed keys', () => {
    for (const file of ['correction-result.json', 'undo-result.json']) {
      const golden = read(`corrections/${file}`) as { page: unknown };
      expect(keysOf(golden)).toEqual(Object.keys(resultKeys).sort());
      expect(keysOf(golden.page)).toEqual(Object.keys(pageKeys).sort());
    }
    const result = read('corrections/correction-result.json') as CorrectionResultView;
    expect(result.writeAs).toEqual({ heardAs: expect.any(String), writeAs: expect.any(String) });
    expect((read('corrections/undo-result.json') as CorrectionResultView).writeAs).toBeNull();
  });

  it('the line_changed body is { error, currentText }', () => {
    const body: LineChangedBody = { error: 'line_changed', currentText: 'x' };
    expectMatchesGolden('corrections/line-changed.json', body);
  });

  it('correct posts the request and returns the page and writeAs', async () => {
    let sent: { path: string; body: unknown } | undefined;
    restore = stubContract({
      'POST /api/recordings/r1/segments/2/correction': 'corrections/correction-result.json',
    });
    const real = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      sent = { path: String(input), body: JSON.parse(String(init?.body)) };
      return real(input, init);
    };
    const request = read('corrections/correct-request.json') as CorrectLineRequest;
    const result = await correctionsApi.correct('r1', 2, request);
    expect(sent).toEqual({ path: '/api/recordings/r1/segments/2/correction', body: request });
    expect(result.writeAs?.writeAs).toBe('kubectl');
    expect(result.page.canCorrect).toBe(true);
  });

  it('undo posts without a body and returns writeAs null', async () => {
    restore = stubContract({
      'POST /api/recordings/r1/corrections/c1/undo': 'corrections/undo-result.json',
    });
    const result = await correctionsApi.undo('r1', 'c1');
    expect(result.writeAs).toBeNull();
  });

  it('a 409 line_changed carries the current text', async () => {
    restore = stubContract({
      'POST /api/recordings/r1/segments/2/correction': {
        status: 409,
        file: 'corrections/line-changed.json',
      },
    });
    const error = await correctionsApi
      .correct('r1', 2, { view: 'clean', text: 'a', expectedText: 'b' })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(LineChangedError);
    expect((error as LineChangedError).currentText).toBe(
      (read('corrections/line-changed.json') as LineChangedBody).currentText,
    );
    expect((error as ApiError).status).toBe(409);
  });

  it.each([
    ['cleanup_running', 409, 'error-cleanup-running.json'],
    ['no_audio', 409, 'error-no-audio.json'],
    ['not_joined', 403, 'error-not-joined.json'],
    ['Recording not found.', 404, 'error-not-found.json'],
  ])('a refusal reads as ApiError(%s, %i)', async (message, status, file) => {
    restore = stubContract({
      'POST /api/recordings/r1/segments/2/correction': { status, file: `corrections/${file}` },
    });
    const error = await correctionsApi
      .correct('r1', 2, { view: 'raw', text: 'a', expectedText: 'b' })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).not.toBeInstanceOf(LineChangedError);
    expect(error).toMatchObject({ message, status });
  });

  it('a 409 line_changed without a text for currentText is a plain 409, never an empty line', async () => {
    for (const body of [
      { error: 'line_changed' },
      { error: 'line_changed', currentText: null },
      { error: 'line_changed', currentText: 7 },
    ]) {
      stubFetch(409, body);
      const error = await correctionsApi
        .correct('r1', 2, { view: 'clean', text: 'a', expectedText: 'b' })
        .catch((e: unknown) => e);
      expect(error).not.toBeInstanceOf(LineChangedError);
      expect(error).toBeInstanceOf(ApiError);
      expect(error).toMatchObject({ message: 'line_changed', status: 409 });
    }
  });

  it('a 409 that is not JSON reads as the shared client reads it', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('nope', { status: 409 })));
    const error = await correctionsApi.undo('r1', 'c1').catch((e: unknown) => e);
    expect(error).not.toBeInstanceOf(LineChangedError);
    expect(error).toMatchObject({ message: 'Request failed (409)', status: 409 });
  });

  it('a 401 goes to the sign-in page through the registered handler', async () => {
    window.history.pushState({}, '', '/recordings/r1?view=raw');
    stubFetch(401);
    const onUnauthorized = vi.fn();
    setOnUnauthorized(onUnauthorized);
    const error = await correctionsApi
      .correct('r1', 2, { view: 'raw', text: 'a', expectedText: 'b' })
      .catch((e: unknown) => e);
    expect(onUnauthorized).toHaveBeenCalledWith(
      '/sign-in?returnTo=%2Frecordings%2Fr1%3Fview%3Draw',
    );
    expect(error).toMatchObject({ message: 'Not authorized', status: 401 });
  });
});
