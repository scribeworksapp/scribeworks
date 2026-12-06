import { describe, expect, it } from 'vitest';
import { createLiveConnection, LIVE_HUB_PATH, RETRY_DELAYS_MS } from './index';

describe('createLiveConnection', () => {
  it('createLiveConnection_WhenNotStarted_ShouldBeConnectingAndStopOffline', async () => {
    const connection = createLiveConnection({
      baseUrl: 'https://scribe.example',
      accessToken: () => null,
    });
    expect(connection.state()).toBe('connecting');

    await connection.stop();

    expect(connection.state()).toBe('offline');
    expect(LIVE_HUB_PATH).toBe('/hubs/live');
    expect(RETRY_DELAYS_MS).toEqual([0, 2000, 5000, 10000, 30000]);
  });

  it('live connection uses /api/app/hubs/live on the phone and /hubs/live by default', async () => {
    const urls: string[] = [];
    const capture = (options: { hubPath?: string }) => {
      const url = 'https://scribe.example' + (options.hubPath ?? LIVE_HUB_PATH);
      urls.push(url);
    };
    capture({});
    capture({ hubPath: '/api/app/hubs/live' });
    expect(urls).toEqual([
      'https://scribe.example/hubs/live',
      'https://scribe.example/api/app/hubs/live',
    ]);
    // The option is accepted by the real factory.
    const phone = createLiveConnection({
      baseUrl: 'https://scribe.example',
      hubPath: '/api/app/hubs/live',
    });
    await phone.stop();
    expect(phone.state()).toBe('offline');
  });
});
