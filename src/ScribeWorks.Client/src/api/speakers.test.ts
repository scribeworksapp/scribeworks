import { afterEach, describe, expect, it, vi } from 'vitest';
import { stubFetch } from '../test-support/stubFetch';
import { ApiError } from './client';
import {
  identify,
  merge,
  moveSegments,
  names,
  rename,
  setIsMe,
  splitSegment,
  unmerge,
} from './speakers';

const view = { id: 'r' };

function call(fetchMock: ReturnType<typeof stubFetch>) {
  const [path, init] = fetchMock.mock.calls[0];
  return { path, method: init.method, body: init.body ? JSON.parse(init.body) : undefined };
}

describe('speakers api', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('rename patches the name and resolves to the view', async () => {
    const fetchMock = stubFetch(200, view);
    expect(await rename('r 1', 's/1', 'Mara')).toEqual(view);
    expect(call(fetchMock)).toEqual({
      path: '/api/recordings/r%201/speakers/s%2F1',
      method: 'PATCH',
      body: { name: 'Mara' },
    });
  });

  it('rename sends null to clear the name', async () => {
    const fetchMock = stubFetch(200, view);
    await rename('r', 's', null);
    expect(call(fetchMock).body).toEqual({ name: null });
  });

  it('merge posts the target speaker', async () => {
    const fetchMock = stubFetch(200, view);
    expect(await merge('r', 's', 't')).toEqual(view);
    expect(call(fetchMock)).toEqual({
      path: '/api/recordings/r/speakers/s/merge',
      method: 'POST',
      body: { intoSpeakerId: 't' },
    });
  });

  it('unmerge posts with no body', async () => {
    const fetchMock = stubFetch(200, view);
    expect(await unmerge('r', 's')).toEqual(view);
    expect(call(fetchMock)).toEqual({
      path: '/api/recordings/r/speakers/s/unmerge',
      method: 'POST',
      body: undefined,
    });
  });

  it('moveSegments posts the indexes and target', async () => {
    const fetchMock = stubFetch(200, view);
    expect(await moveSegments('r', [12, 13], null)).toEqual(view);
    expect(call(fetchMock)).toEqual({
      path: '/api/recordings/r/segments/move',
      method: 'POST',
      body: { indexes: [12, 13], toSpeakerId: null },
    });
  });

  it('splitSegment posts the character and target', async () => {
    const fetchMock = stubFetch(200, view);
    expect(await splitSegment('r', 12, 27, 's')).toEqual(view);
    expect(call(fetchMock)).toEqual({
      path: '/api/recordings/r/segments/12/split',
      method: 'POST',
      body: { atChar: 27, toSpeakerId: 's' },
    });
  });

  it('identify resolves on 202', async () => {
    const fetchMock = stubFetch(202, view);
    expect(await identify('r', true, 3)).toEqual(view);
    expect(call(fetchMock)).toEqual({
      path: '/api/recordings/r/speakers/identify',
      method: 'POST',
      body: { keepFixes: true, expectedSpeakers: 3 },
    });
  });

  it('names gets suggestions with the prefix encoded', async () => {
    const reply = { names: [{ name: 'Lena Fischer', usedLabel: '6 recordings' }] };
    const fetchMock = stubFetch(200, reply);
    expect(await names('Le & na')).toEqual(reply);
    expect(call(fetchMock)).toMatchObject({
      path: '/api/speaker-names?q=Le%20%26%20na',
      method: 'GET',
    });
  });

  it.each([
    [409, 'speakers_busy'],
    [409, 'needs_audio'],
    [400, 'invalid_request'],
  ])('a %i rejects with the error code %s', async (status, code) => {
    stubFetch(status, { error: code });
    const failure = await identify('r', true, null).catch((e: unknown) => e);
    expect(failure).toBeInstanceOf(ApiError);
    expect(failure).toMatchObject({ status, message: code });
  });

  it('setIsMe posts isMe and resolves to the view', async () => {
    const fetchMock = stubFetch(200, view);
    expect(await setIsMe('r 1', 's/1', true)).toEqual(view);
    expect(call(fetchMock)).toEqual({
      path: '/api/recordings/r%201/speakers/s%2F1/me',
      method: 'POST',
      body: { isMe: true },
    });
  });

  it('setIsMe rejects with speakers_busy', async () => {
    stubFetch(409, { error: 'speakers_busy' });
    const failure = await setIsMe('r', 's', false).catch((e: unknown) => e);
    expect(failure).toBeInstanceOf(ApiError);
    expect(failure).toMatchObject({ status: 409, message: 'speakers_busy' });
  });
});
