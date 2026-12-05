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
});
