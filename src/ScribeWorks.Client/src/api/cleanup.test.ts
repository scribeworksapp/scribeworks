import { afterEach, describe, expect, it } from 'vitest';
import { stubContract } from '../test-support/stubContract';
import { ApiError } from './client';
import { cleanupApi } from './cleanup';
import type { ChangesView, CleanupView } from './cleanupTypes';
import { recordingApi } from './recording';

// Compile-time exact: a key added to or dropped from the type fails the build until this list follows.
const viewKeys: Record<keyof CleanupView, true> = {
  state: true,
  mode: true,
  defaultMode: true,
  openIn: true,
  pillLabel: true,
  progress: true,
  banner: true,
  card: true,
  failedParts: true,
  modes: true,
  segments: true,
};
const changesKeys: Record<keyof ChangesView, true> = { segments: true, legend: true };

const states = [
  'none',
  'off',
  'not-set-up',
  'queued',
  'running',
  'ready',
  'partial',
  'failed',
  'kept-raw',
  'vocabulary-changed',
  'page',
];

describe('cleanupApi', () => {
  let restore = () => {};
  afterEach(() => restore());

  it.each(states)('every golden loads and type-checks: cleanup-%s.json', async (name) => {
    restore = stubContract({
      'GET /api/recordings/r1/cleanup': `cleanup/cleanup-${name}.json`,
    });

    const view = await cleanupApi.get('r1');

    expect(Object.keys(view).sort()).toEqual(Object.keys(viewKeys).sort());
  });

  it('every golden loads and type-checks: changes.json', async () => {
    restore = stubContract({
      'GET /api/recordings/r1/cleanup/changes': 'cleanup/changes.json',
    });

    const changes = await cleanupApi.changes('r1');

    expect(Object.keys(changes).sort()).toEqual(Object.keys(changesKeys).sort());
    expect(changes.segments[0].tokens[6]).toMatchObject({ kind: 'vocab', heardAs: 'cube control' });
  });

  it('runs with the request golden and takes the 202 view', async () => {
    restore = stubContract({
      'POST /api/recordings/r1/cleanup': { status: 202, file: 'cleanup/cleanup-queued.json' },
    });

    expect((await cleanupApi.run('r1', { mode: 'polished', partIndex: null })).state).toBe(
      'queued',
    );
  });

  it('a 409 becomes an ApiError with its code', async () => {
    restore = stubContract({
      'POST /api/recordings/r1/cleanup': { status: 409, file: 'cleanup/error-not-set-up.json' },
    });

    const error = await cleanupApi.run('r1').catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 409, message: expect.stringContaining('isn') });
  });

  it('a 400 carries its field', async () => {
    restore = stubContract({
      'POST /api/recordings/r1/cleanup': { status: 400, file: 'cleanup/error-bad-request.json' },
    });

    await expect(cleanupApi.run('r1')).rejects.toMatchObject({ status: 400, field: 'mode' });
  });

  it('a 404 for no clean text carries the status', async () => {
    restore = stubContract({
      'GET /api/recordings/r1/cleanup/changes': {
        status: 404,
        file: 'cleanup/error-no-clean-text.json',
      },
    });

    await expect(cleanupApi.changes('r1')).rejects.toMatchObject({ status: 404 });
  });

  it('builds the transcript url for each version', () => {
    expect(recordingApi.transcriptUrl('r1', 'txt')).toBe(
      '/api/recordings/r1/transcript?format=txt',
    );
    expect(recordingApi.transcriptUrl('r1', 'md', 'clean')).toBe(
      '/api/recordings/r1/transcript?format=md&version=clean',
    );
  });
});
