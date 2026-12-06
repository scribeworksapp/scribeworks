import type { LockCardNative, PendingStop, RecorderStatus } from '../../../modules/lock-card';

type Method = Exclude<keyof LockCardNative, 'addListener' | 'getStatus'>;

export interface FakeLockCard extends LockCardNative {
  // Simulates a Stop pressed on the lock-screen card: the same path as stop(), without the call.
  emitStoppedFromCard(): PendingStop;
  setMeteringDb(db: number): void;
  // Adds recorded time while recording.
  advance(ms: number): void;
  // The next call to this method rejects with the error, once.
  failNext(method: Method, error: Error): void;
}

const MAX_BOOKMARKS = 1000;
const idle: RecorderStatus = {
  phase: 'idle',
  id: null,
  elapsedMs: 0,
  meteringDb: null,
  bookmarkCount: 0,
};

// In memory, like the real module: pending stops hold until acked, every stop ends with onStatus idle.
export function createFakeLockCard(options: { now?: () => number } = {}): FakeLockCard {
  const now = options.now ?? (() => 0);
  let status: RecorderStatus = { ...idle };
  let meteringDb = -40;
  let startedAtMs = 0;
  let marks: number[] = [];
  let counter = 0;
  const stops: PendingStop[] = [];
  const failures = new Map<Method, Error>();
  const statusListeners = new Set<(status: RecorderStatus) => void>();
  const stoppedListeners = new Set<(stop: PendingStop) => void>();

  const guard = (method: Method) => {
    const error = failures.get(method);
    if (error) {
      failures.delete(method);
      throw error;
    }
  };
  const emitStatus = () => {
    const snapshot = { ...status };
    statusListeners.forEach((listener) => listener(snapshot));
  };
  const finish = (): PendingStop => {
    const stop: PendingStop = {
      id: status.id as string,
      fileUri: `file:///documents/recordings/${status.id}.m4a`,
      durationMs: Math.max(1, status.elapsedMs),
      startedAtMs,
      utcOffsetMinutes: 0,
      bookmarksMs: [...marks],
    };
    stops.push(stop);
    status = { ...idle };
    marks = [];
    stoppedListeners.forEach((listener) => listener(stop));
    emitStatus();
    return stop;
  };
  const requireActive = (what: string) => {
    if (status.phase === 'idle') throw new Error(`Not recording: ${what}`);
  };

  const fake: FakeLockCard = {
    async start() {
      guard('start');
      if (status.phase !== 'idle') throw new Error('Already recording');
      counter++;
      startedAtMs = now();
      status = {
        phase: 'recording',
        id: `00000000-0000-4000-8000-${String(counter).padStart(12, '0')}`,
        elapsedMs: 0,
        meteringDb,
        bookmarkCount: 0,
      };
      emitStatus();
      return { ...status };
    },
    async pause() {
      guard('pause');
      requireActive('pause');
      status = { ...status, phase: 'paused', meteringDb: null };
      emitStatus();
    },
    async resume() {
      guard('resume');
      requireActive('resume');
      status = { ...status, phase: 'recording', meteringDb };
      emitStatus();
    },
    async bookmark() {
      guard('bookmark');
      requireActive('bookmark');
      if (marks.length >= MAX_BOOKMARKS) return;
      marks.push(status.elapsedMs);
      status = { ...status, bookmarkCount: marks.length };
      emitStatus();
    },
    async stop() {
      guard('stop');
      requireActive('stop');
      return finish();
    },
    async discard() {
      guard('discard');
      requireActive('discard');
      status = { ...idle };
      marks = [];
      emitStatus();
    },
    getStatus: () => ({ ...status }),
    async pendingStops() {
      guard('pendingStops');
      return stops.map((stop) => ({ ...stop }));
    },
    async ackStop(id) {
      guard('ackStop');
      const index = stops.findIndex((stop) => stop.id === id);
      if (index >= 0) stops.splice(index, 1);
    },
    async cardsEnabled() {
      guard('cardsEnabled');
      return true;
    },
    addListener(event: 'onStatus' | 'onStopped', listener: never) {
      const set = (event === 'onStatus' ? statusListeners : stoppedListeners) as Set<unknown>;
      set.add(listener);
      return { remove: () => void set.delete(listener) };
    },
    emitStoppedFromCard() {
      requireActive('card stop');
      return finish();
    },
    setMeteringDb(db) {
      meteringDb = db;
      if (status.phase === 'recording') status = { ...status, meteringDb: db };
    },
    advance(ms) {
      if (status.phase === 'recording') status = { ...status, elapsedMs: status.elapsedMs + ms };
    },
    failNext(method, error) {
      failures.set(method, error);
    },
  };
  return fake;
}
