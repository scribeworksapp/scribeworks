import { afterEach, describe, expect, it, vi } from 'vitest';
import { stubFetch } from '../test-support/stubFetch';
import { createDeviceSessionCode, listDeviceSessions, revokeDeviceSession } from './deviceSessions';

describe('deviceSessions', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('createDeviceSessionCode posts the code request', async () => {
    const fetchMock = stubFetch(200, { openAppUrl: 'scribeworks://signed-in?code=x' });

    const response = await createDeviceSessionCode({
      challenge: 'c',
      state: 's',
      deviceName: 'Pixel 9',
    });

    const [path, init] = fetchMock.mock.calls[0];
    expect(path).toBe('/api/auth/device-sessions/codes');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ challenge: 'c', state: 's', deviceName: 'Pixel 9' });
    expect(response.openAppUrl).toBe('scribeworks://signed-in?code=x');
  });

  it('listDeviceSessions gets the devices', async () => {
    const fetchMock = stubFetch(200, { devices: [] });

    expect(await listDeviceSessions()).toEqual({ devices: [] });
    expect(fetchMock.mock.calls[0][0]).toBe('/api/auth/device-sessions');
  });

  it('revokeDeviceSession deletes the session by id', async () => {
    const fetchMock = stubFetch(204);

    await revokeDeviceSession('a b');

    const [path, init] = fetchMock.mock.calls[0];
    expect(path).toBe('/api/auth/device-sessions/a%20b');
    expect(init.method).toBe('DELETE');
  });
});
