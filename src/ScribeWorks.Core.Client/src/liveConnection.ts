import type { LiveEvent } from './liveEvent';

// Contract L4. The server side is src/ScribeWorks.WebApi/Features/Live/LiveHub.cs.
export type LiveState = 'connecting' | 'live' | 'reconnecting' | 'offline';

export const LIVE_HUB_PATH = '/hubs/live';

// LiveHub.EVENT_METHOD: the client method every event arrives on.
export const LIVE_EVENT_METHOD = 'liveEvent';

// The back-off of the first connect (SignalR doesn't retry it) and of every reconnect. The last delay repeats for ever.
export const RETRY_DELAYS_MS: readonly number[] = [0, 2000, 5000, 10000, 30000];

export interface LiveConnectionOptions {
  // '' on the web (same origin); the server URL on the phone.
  baseUrl: string;
  // The phone's swd_ secret. Absent on the web, where the browser sends the cookie.
  accessToken?: () => string | null;
  // The hub's path on the server. Defaults to LIVE_HUB_PATH; the phone passes its /api/app/ alias (D5).
  hubPath?: string;
}

export interface LiveConnection {
  // Idempotent. Retries the first connect itself on RETRY_DELAYS_MS.
  start(): void;
  // Goes 'offline' and never retries. start() after stop() is not supported: make a new connection.
  stop(): Promise<void>;
  state(): LiveState;
  onState(listener: (s: LiveState) => void): () => void;
  // Unknown `type` values are dropped.
  onEvent(listener: (e: LiveEvent) => void): () => void;
  // Negotiate or connect refused (401 or 403), on the first start or on a reconnect: 'offline', no retries.
  onRefused(listener: (status: 401 | 403) => void): () => void;
}
