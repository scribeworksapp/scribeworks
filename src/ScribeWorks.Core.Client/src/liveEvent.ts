// Contract L1: the events the server sends on LiveHub's "liveEvent" method. Ids only, never text.
export type LiveEvent =
  | { type: 'recordingChanged'; recordingId: string }
  | { type: 'recordingDeleted'; recordingId: string }
  | { type: 'devicesChanged' }
  | { type: 'accountChanged' }
  | { type: 'peopleChanged' }
  | { type: 'transcriptionChanged' };

const LIVE_EVENT_TYPES: ReadonlySet<string> = new Set<LiveEvent['type']>([
  'recordingChanged',
  'recordingDeleted',
  'devicesChanged',
  'accountChanged',
  'peopleChanged',
  'transcriptionChanged',
]);

// True for a frame whose type this client knows. A newer server may send types this build doesn't, and they're dropped.
export function isLiveEvent(frame: unknown): frame is LiveEvent {
  const type = (frame as { type?: unknown } | null)?.type;
  return typeof type === 'string' && LIVE_EVENT_TYPES.has(type);
}
