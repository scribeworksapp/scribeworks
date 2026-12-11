import { afterEach, describe, expect, it, vi } from 'vitest';
import { stubFetch } from '../test-support/stubFetch';
import { ApiError, api, setOnUnauthorized } from './client';

describe('client', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('serializes the body and sets the content type on writes', async () => {
    const fetchMock = stubFetch(201, {});

    await api.post('/api/recordings', { title: 'X' });

    const [, init] = fetchMock.mock.calls[0];
    expect(init.body).toBe('{"title":"X"}');
    expect(init.headers['Content-Type']).toBe('application/json');
  });

  it('patch sends JSON', async () => {
    const fetchMock = stubFetch(200, { title: 'New' });

    await expect(api.patch('/api/recordings/7', { title: 'New' })).resolves.toEqual({
      title: 'New',
    });

    const [path, init] = fetchMock.mock.calls[0];
    expect(path).toBe('/api/recordings/7');
    expect(init.method).toBe('PATCH');
    expect(init.body).toBe('{"title":"New"}');
    expect(init.headers['Content-Type']).toBe('application/json');
  });

  it('uses same-origin cookies and sends no authorization header', async () => {
    const fetchMock = stubFetch(200, {});

    await api.get('/api/me');

    const [, init] = fetchMock.mock.calls[0];
    expect(init.credentials).toBe('same-origin');
    expect(init.headers.Authorization).toBeUndefined();
  });

  it('surfaces the API error body message on failure', async () => {
    stubFetch(404, { error: 'Recording 7 not found.' });

    await expect(api.get('/api/recordings/7')).rejects.toThrow('Recording 7 not found.');
  });

  it('falls back to a generic message when the error body is not JSON', async () => {
    stubFetch(500);

    await expect(api.get('/api/recordings')).rejects.toThrow('Request failed (500)');
  });

  it('returns undefined for 204 responses', async () => {
    stubFetch(204);

    await expect(api.del('/api/recordings/1')).resolves.toBeUndefined();
  });

  it('401 sends to sign-in with returnTo', async () => {
    window.history.pushState({}, '', '/recordings/7?x=1');
    stubFetch(401);
    const onUnauthorized = vi.fn();
    setOnUnauthorized(onUnauthorized);

    await expect(api.get('/api/recordings/7')).rejects.toThrow(ApiError);

    expect(onUnauthorized).toHaveBeenCalledWith('/sign-in?returnTo=%2Frecordings%2F7%3Fx%3D1');
  });

  it("a refused password sign-in's 401 is an answer, not a trip to sign-in", async () => {
    stubFetch(401, { error: 'sign_in_refused' });
    const onUnauthorized = vi.fn();
    setOnUnauthorized(onUnauthorized);

    const error = await api.post('/api/auth/password', {}).catch((e: unknown) => e);

    expect(error).toMatchObject({ status: 401, message: 'sign_in_refused' });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('carries the status and the field of a 400', async () => {
    stubFetch(400, { error: 'A template needs a name.', field: 'name' });

    const error = await api.post('/api/summary-templates', {}).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 400,
      field: 'name',
      message: 'A template needs a name.',
    });
  });

  it('leaves the field out when the 400 names none', async () => {
    stubFetch(400, { error: 'The summary cannot be blank.' });

    const error = await api.put('/api/recordings/7/summary', {}).catch((e: unknown) => e);

    expect((error as ApiError).field).toBeUndefined();
  });

  describe('sendBlob', () => {
    it('sendBlob sends the blob as the body with its own content type', async () => {
      const fetchMock = stubFetch(200, { ok: true });
      const blob = new Blob(['abc'], { type: 'audio/webm;codecs=opus' });

      await expect(api.sendBlob('POST', '/api/voice-profile/test', blob)).resolves.toEqual({
        ok: true,
      });

      const [path, init] = fetchMock.mock.calls[0];
      expect(path).toBe('/api/voice-profile/test');
      expect(init.method).toBe('POST');
      expect(init.body).toBe(blob);
      expect(init.headers['Content-Type']).toBe('audio/webm;codecs=opus');
      expect(init.credentials).toBe('same-origin');
    });

    it('sendBlob uses application/octet-stream for a blob with no type', async () => {
      const fetchMock = stubFetch(200, {});

      await api.sendBlob('POST', '/api/voice-profile/test', new Blob(['abc']));

      expect(fetchMock.mock.calls[0][1].headers['Content-Type']).toBe('application/octet-stream');
    });

    it('sendBlob rejects with the API error code', async () => {
      stubFetch(400, { error: 'bad_audio' });

      const error = await api
        .sendBlob('POST', '/api/voice-profile/test', new Blob(['x'], { type: 'audio/wav' }))
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ApiError);
      expect(error).toMatchObject({ status: 400, message: 'bad_audio' });
    });

    it('sendBlob sends a 401 to sign-in', async () => {
      window.history.pushState({}, '', '/settings');
      stubFetch(401);
      const onUnauthorized = vi.fn();
      setOnUnauthorized(onUnauthorized);

      await expect(
        api.sendBlob('POST', '/api/voice-profile/test', new Blob(['x'], { type: 'audio/wav' })),
      ).rejects.toThrow(ApiError);

      expect(onUnauthorized).toHaveBeenCalledWith('/sign-in?returnTo=%2Fsettings');
    });
  });
});
