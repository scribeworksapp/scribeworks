import { HttpError, type IRetryPolicy } from '@microsoft/signalr';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openLiveConnection, type Hub } from './hubConnection';
import type { LiveEvent } from './liveEvent';
import type { LiveState } from './liveConnection';

// What SignalR throws when negotiate answers 401: a plain Error whose message carries the status.
const NEGOTIATE_401 = new Error(
  `Failed to complete negotiation with the server: ${new HttpError('Unauthorized', 401)}`,
);
const OFFLINE = new Error('Failed to fetch');

// A hub that does what the test says, playing SignalR's part: its start() takes the next result, and dropAndRetry
// asks the retry policy the way SignalR's automatic reconnect does.
function fakeHub(startResults: (Error | 'ok')[] = []) {
  let policy: IRetryPolicy | undefined;
  const handlers = new Map<string, (...args: unknown[]) => void>();
  let reconnecting: () => void = () => {};
  let reconnected: () => void = () => {};
  let closed: () => void = () => {};
  const hub = {
    start: vi.fn(async () => {
      const result = startResults.shift() ?? 'ok';
      if (result !== 'ok') throw result;
    }),
    stop: vi.fn(async () => {}),
    on: (method: string, handler: (...args: unknown[]) => void) =>
      void handlers.set(method, handler),
    onreconnecting: (callback: () => void) => void (reconnecting = callback),
    onreconnected: (callback: () => void) => void (reconnected = callback),
    onclose: (callback: () => void) => void (closed = callback),
  } satisfies Hub;
  const connection = openLiveConnection((retryPolicy) => {
    policy = retryPolicy;
    return hub;
  });
  const states: LiveState[] = [];
  connection.onState((s) => states.push(s));
  return {
    connection,
    hub,
    states,
    frame: (frame: unknown) => handlers.get('liveEvent')?.(frame),
    // SignalR's _reconnect: asks the policy for each try, and closes when it answers null.
    retry(previousRetryCount: number, retryReason: Error): number | null {
      const delay = policy!.nextRetryDelayInMilliseconds({
        previousRetryCount,
        elapsedMilliseconds: 0,
        retryReason,
      });
      if (delay === null) closed();
      else if (previousRetryCount === 0) reconnecting();
      return delay;
    },
    reconnected: () => reconnected(),
    // The server closed the connection and said not to reconnect.
    close: () => closed(),
  };
}

describe('live connection', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('start_WhenFirstConnectFails_ShouldRetryOnTheDelaysAndGoLive', async () => {
    const { connection, hub, states } = fakeHub([OFFLINE, OFFLINE, OFFLINE]);

    connection.start();
    connection.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(hub.start).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1999);
    expect(hub.start).toHaveBeenCalledTimes(2);
    expect(connection.state()).toBe('connecting');
    await vi.advanceTimersByTimeAsync(1);
    expect(hub.start).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(5000);

    expect(hub.start).toHaveBeenCalledTimes(4);
    expect(connection.state()).toBe('live');
    expect(states).toEqual(['live']);
  });

  it('start_WhenFirstConnectKeepsFailing_ShouldRepeatTheLastDelay', async () => {
    const { connection, hub } = fakeHub(Array(8).fill(OFFLINE));

    connection.start();
    await vi.advanceTimersByTimeAsync(0 + 2000 + 5000 + 10000 + 30000);
    expect(hub.start).toHaveBeenCalledTimes(6);
    await vi.advanceTimersByTimeAsync(29999);
    expect(hub.start).toHaveBeenCalledTimes(6);
    await vi.advanceTimersByTimeAsync(1);

    expect(hub.start).toHaveBeenCalledTimes(7);
  });

  it('start_WhenNegotiateIs401_ShouldCallOnRefusedAndGoOffline', async () => {
    const { connection, hub, states } = fakeHub([NEGOTIATE_401]);
    const refused: number[] = [];
    connection.onRefused((status) => refused.push(status));

    connection.start();
    await vi.advanceTimersByTimeAsync(60000);

    expect(refused).toEqual([401]);
    expect(states).toEqual(['offline']);
    expect(hub.start).toHaveBeenCalledTimes(1);
  });

  it('start_WhenRefusedWith403StatusCode_ShouldCallOnRefused', async () => {
    const { connection } = fakeHub([new HttpError('Forbidden', 403)]);
    const refused: number[] = [];
    connection.onRefused((status) => refused.push(status));

    connection.start();
    await vi.advanceTimersByTimeAsync(0);

    expect(refused).toEqual([403]);
    expect(connection.state()).toBe('offline');
  });

  it('onEvent_WhenUnknownType_ShouldDropIt', async () => {
    const { connection, frame } = fakeHub();
    const events: LiveEvent[] = [];
    connection.onEvent((e) => events.push(e));
    connection.start();
    await vi.advanceTimersByTimeAsync(0);

    frame({ type: 'somethingNew', recordingId: 'r1' });
    frame(null);
    frame({ type: 'recordingChanged', recordingId: 'r2' });

    expect(events).toEqual([{ type: 'recordingChanged', recordingId: 'r2' }]);
  });

  it('reconnect_WhenConnectionDrops_ShouldGoReconnectingThenLive', async () => {
    const { connection, states, retry, reconnected } = fakeHub();
    connection.start();
    await vi.advanceTimersByTimeAsync(0);

    expect(retry(0, new Error('WebSocket closed with status code: 1006'))).toBe(0);
    expect(connection.state()).toBe('reconnecting');
    expect(retry(1, OFFLINE)).toBe(2000);
    expect(retry(9, OFFLINE)).toBe(30000);
    reconnected();

    expect(states).toEqual(['live', 'reconnecting', 'live']);
  });

  it('reconnect_WhenNegotiateIs401_ShouldCallOnRefusedAndGoOffline', async () => {
    const { connection, hub, states, retry } = fakeHub();
    const refused: number[] = [];
    connection.onRefused((status) => refused.push(status));
    connection.start();
    await vi.advanceTimersByTimeAsync(0);

    retry(0, new Error('Server timeout elapsed without receiving a message from the server.'));
    expect(retry(1, NEGOTIATE_401)).toBeNull();
    await vi.advanceTimersByTimeAsync(60000);

    expect(refused).toEqual([401]);
    expect(states).toEqual(['live', 'reconnecting', 'offline']);
    expect(hub.start).toHaveBeenCalledTimes(1);
  });

  it('reconnect_WhenServerClosesWithoutReconnect_ShouldConnectAgain', async () => {
    const { connection, hub, states, close } = fakeHub();
    connection.start();
    await vi.advanceTimersByTimeAsync(0);

    close();
    expect(connection.state()).toBe('reconnecting');
    await vi.advanceTimersByTimeAsync(0);

    expect(hub.start).toHaveBeenCalledTimes(2);
    expect(states).toEqual(['live', 'reconnecting', 'live']);
  });

  // A server-side Abort sends Close with allowReconnect=false, so a phone whose session was ended reaches the 401
  // through the restart in onclose, not through SignalR's automatic reconnect.
  it('reconnect_WhenServerClosesAndNegotiateIs401_ShouldCallOnRefusedAndGoOffline', async () => {
    const { connection, hub, states, close } = fakeHub(['ok', NEGOTIATE_401]);
    const refused: number[] = [];
    connection.onRefused((status) => refused.push(status));
    connection.start();
    await vi.advanceTimersByTimeAsync(0);

    close();
    await vi.advanceTimersByTimeAsync(60000);

    expect(refused).toEqual([401]);
    expect(states).toEqual(['live', 'reconnecting', 'offline']);
    expect(hub.start).toHaveBeenCalledTimes(2);
  });

  it('stop_WhenCalled_ShouldGoOfflineAndNotRetry', async () => {
    const { connection, hub, states, frame } = fakeHub([OFFLINE, OFFLINE]);
    const events: LiveEvent[] = [];
    connection.onEvent((e) => events.push(e));
    connection.start();
    await vi.advanceTimersByTimeAsync(0);

    await connection.stop();
    connection.start();
    frame({ type: 'devicesChanged' });
    await vi.advanceTimersByTimeAsync(60000);

    expect(states).toEqual(['offline']);
    expect(hub.stop).toHaveBeenCalledTimes(1);
    expect(hub.start).toHaveBeenCalledTimes(2);
    expect(events).toEqual([]);
  });
});
