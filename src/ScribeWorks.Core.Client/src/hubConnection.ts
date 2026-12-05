import type { IRetryPolicy } from '@microsoft/signalr';
import { isLiveEvent, type LiveEvent } from './liveEvent';
import {
  LIVE_EVENT_METHOD,
  RETRY_DELAYS_MS,
  type LiveConnection,
  type LiveState,
} from './liveConnection';
import { listeners } from './listeners';

// The slice of SignalR's HubConnection a live connection uses.
export interface Hub {
  start(): Promise<void>;
  stop(): Promise<void>;
  on(method: string, handler: (...args: unknown[]) => void): void;
  onreconnecting(callback: (error?: Error) => void): void;
  onreconnected(callback: (connectionId?: string) => void): void;
  onclose(callback: (error?: Error) => void): void;
}

// Builds the hub with this retry policy for withAutomaticReconnect. createLiveConnection passes SignalR's builder; the
// tests pass a fake hub, since jsdom and Node can't open a real one.
export type BuildHub = (retryPolicy: IRetryPolicy) => Hub;

// The state machine of contract L4 around any hub.
export function openLiveConnection(buildHub: BuildHub): LiveConnection {
  const states = listeners<LiveState>();
  const events = listeners<LiveEvent>();
  const refusals = listeners<401 | 403>();
  let current: LiveState = 'connecting';
  let started = false;
  // After stop() or a refusal nothing moves the state again.
  let finished = false;
  let retry: ReturnType<typeof setTimeout> | undefined;

  const go = (next: LiveState) => {
    if (finished || current === next) return;
    current = next;
    states.emit(next);
  };
  const refuse = (status: 401 | 403) => {
    go('offline');
    finished = true;
    clearTimeout(retry);
    refusals.emit(status);
  };

  const hub = buildHub({
    nextRetryDelayInMilliseconds: ({ previousRetryCount, retryReason }) => {
      const status = refusal(retryReason);
      if (status !== undefined) {
        refuse(status);
        return null;
      }
      return delay(previousRetryCount);
    },
  });
  hub.on(LIVE_EVENT_METHOD, (frame) => {
    if (!finished && isLiveEvent(frame)) events.emit(frame);
  });
  hub.onreconnecting(() => go('reconnecting'));
  hub.onreconnected(() => go('live'));
  // With a retry policy that never gives up, the hub closes by itself only when the server closed the connection and
  // said not to reconnect. Connect again, as for a first start.
  hub.onclose(() => {
    if (finished) return;
    go('reconnecting');
    connect(0);
  });

  // SignalR doesn't retry a first start that fails, so this does, on the same delays as a reconnect.
  const connect = (attempt: number) => {
    hub.start().then(
      () => go('live'),
      (error: unknown) => {
        if (finished) return;
        const status = refusal(error);
        if (status !== undefined) refuse(status);
        else retry = setTimeout(() => connect(attempt + 1), delay(attempt));
      },
    );
  };

  return {
    start() {
      if (started || finished) return;
      started = true;
      connect(0);
    },
    async stop() {
      go('offline');
      finished = true;
      clearTimeout(retry);
      await hub.stop();
    },
    state: () => current,
    onState: states.add,
    onEvent: events.add,
    onRefused: refusals.add,
  };
}

function delay(previousRetryCount: number): number {
  return RETRY_DELAYS_MS[Math.min(previousRetryCount, RETRY_DELAYS_MS.length - 1)];
}

// A refused negotiate or connect. SignalR rethrows a refused negotiate as an error with no statusCode, so only the
// message carries it ("... Status code '401'").
function refusal(error: unknown): 401 | 403 | undefined {
  const status = (error as { statusCode?: unknown } | null)?.statusCode;
  if (status === 401 || status === 403) return status;
  const message = (error as { message?: unknown } | null)?.message;
  const match = typeof message === 'string' ? /Status code '(401|403)'/.exec(message) : null;
  return match ? (Number(match[1]) as 401 | 403) : undefined;
}
