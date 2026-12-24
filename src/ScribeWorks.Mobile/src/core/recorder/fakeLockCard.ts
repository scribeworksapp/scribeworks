import type {
  LiveAudio,
  LiveAudioEnd,
  LiveAudioEnded,
  LiveCopy,
  LockCardNative,
  LockStartStatus,
  PendingStop,
  RecorderStatus,
  StartedFrom,
} from '../../../modules/lock-card';

type Method = Exclude<keyof LockCardNative, 'addListener' | 'getStatus' | 'getLiveAudio'>;

export interface FakeLockCard extends LockCardNative {
  // Simulates a Stop pressed on the lock-screen card: the same path as stop(), without the call.
  emitStoppedFromCard(): PendingStop;
  // A stop in native's order (Android): the stop is saved and the recorder goes idle with the stop hidden from
  // pendingStops(); with `drifted` the copy is dropped and onLiveAudioEnded('drifted') is sent; then the stop is shown,
  // onStopped, then onStatus idle. Stop(), emitStoppedFromCard() and the rest keep their own order.
  stopLikeNative(options?: { drifted?: boolean }): PendingStop;
  // Simulates a tile or control start: like start(), but the next stop carries 'lockScreen'.
  startFromLockScreen(): Promise<RecorderStatus>;
  // Sets what lockStartStatus() returns.
  setLockStart(status: LockStartStatus): void;
  setMeteringDb(db: number): void;
  // Adds recorded time while recording, and sends one onLiveAudio for each full 30 s of it that the copy passes.
  advance(ms: number): void;
  // The copy stops early: onLiveAudioEnded, no live audio, the copy gone. The recording carries on.
  endLiveCopy(reason: LiveAudioEnd): void;
  // The process dies: idle, no pending stop, no events. A copy being written stays in liveCopies().
  kill(): void;
  // The next recoverLiveCopy for the id appends the pending stop and stops before moving the file.
  killDuringRecover(id: string): void;
  // The file:// URIs of the .wav files that recoverLiveCopy has moved into place.
  readonly movedFiles: ReadonlySet<string>;
  // The next call to this method rejects with the error, once.
  failNext(method: Method, error: Error): void;
}

const MAX_BOOKMARKS = 1000;
const LIVE_STEP_MS = 30_000;
const WAV_HEADER_BYTES = 44;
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
  let startedFrom: StartedFrom = 'app';
  let lockStart: LockStartStatus = {
    enabled: false,
    supported: true,
    tileAdded: false,
    recordEntry: false,
  };
  let liveEnabled = false;
  let active: { id: string; readyMs: number } | null = null;
  const copies = new Map<string, LiveCopy & { startedAtMs: number; startedFrom: StartedFrom }>();
  const killedDuringRecover = new Set<string>();
  const movedFiles = new Set<string>();
  const stops: PendingStop[] = [];
  const hidden = new Set<string>();
  const failures = new Map<Method, Error>();
  const statusListeners = new Set<(status: RecorderStatus) => void>();
  const stoppedListeners = new Set<(stop: PendingStop) => void>();
  const liveListeners = new Set<(audio: LiveAudio) => void>();
  const endedListeners = new Set<(ended: LiveAudioEnded) => void>();

  const guard = (method: Method) => {
    const error = failures.get(method);
    if (error) {
      failures.delete(method);
      throw error;
    }
  };
  const liveAudio = (): LiveAudio | null =>
    active && {
      id: active.id,
      uri: `file:///documents/live/${active.id}.wav`,
      dataOffset: WAV_HEADER_BYTES,
      readyMs: active.readyMs,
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
      startedFrom,
    };
    stops.push(stop);
    active = null;
    status = { ...idle };
    marks = [];
    stoppedListeners.forEach((listener) => listener(stop));
    emitStatus();
    return stop;
  };
  const requireActive = (what: string) => {
    if (status.phase === 'idle') throw new Error(`Not recording: ${what}`);
  };

  const begin = (from: StartedFrom): RecorderStatus => {
    if (status.phase !== 'idle') throw new Error('Already recording');
    counter++;
    startedAtMs = now();
    startedFrom = from;
    status = {
      phase: 'recording',
      id: `00000000-0000-4000-8000-${String(counter).padStart(12, '0')}`,
      elapsedMs: 0,
      meteringDb,
      bookmarkCount: 0,
    };
    if (liveEnabled) {
      active = { id: status.id as string, readyMs: 0 };
      copies.set(active.id, { id: active.id, durationMs: 0, startedAtMs, startedFrom: from });
    }
    emitStatus();
    return { ...status };
  };

  const fake: FakeLockCard = {
    async start() {
      guard('start');
      return begin('app');
    },
    async startFromLockScreen() {
      guard('start');
      return begin('lockScreen');
    },
    async setLockStartEnabled(enabled) {
      guard('setLockStartEnabled');
      lockStart = { ...lockStart, enabled };
    },
    async lockStartStatus() {
      guard('lockStartStatus');
      return { ...lockStart };
    },
    async setRecordEntryEnabled(enabled) {
      guard('setRecordEntryEnabled');
      lockStart = { ...lockStart, recordEntry: enabled };
    },
    async requestAddTile() {
      guard('requestAddTile');
      lockStart = { ...lockStart, tileAdded: true };
      return 'added';
    },
    setLockStart(next) {
      lockStart = { ...next };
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
      copies.delete(status.id as string);
      active = null;
      status = { ...idle };
      marks = [];
      emitStatus();
    },
    getStatus: () => ({ ...status }),
    async pendingStops() {
      guard('pendingStops');
      return stops.filter((stop) => !hidden.has(stop.id)).map((stop) => ({ ...stop }));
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
    async setLiveCopyEnabled(enabled) {
      guard('setLiveCopyEnabled');
      liveEnabled = enabled;
    },
    getLiveAudio: liveAudio,
    async liveCopies() {
      guard('liveCopies');
      return [...copies.values()]
        .filter((copy) => copy.id !== active?.id)
        .map(({ id, durationMs }) => ({ id, durationMs }));
    },
    async removeLiveCopy(id) {
      guard('removeLiveCopy');
      if (id !== active?.id) copies.delete(id);
    },
    async recoverLiveCopy(id) {
      guard('recoverLiveCopy');
      const existing = stops.find((stop) => stop.id === id);
      if (existing) {
        if (
          existing.fileUri.endsWith('.wav') &&
          copies.has(id) &&
          !movedFiles.has(existing.fileUri)
        ) {
          movedFiles.add(existing.fileUri);
          copies.delete(id);
        }
        return;
      }
      const copy = copies.get(id);
      if (!copy || id === active?.id) return;
      const fileUri = `file:///documents/recordings/${id}.wav`;
      stops.push({
        id,
        fileUri,
        durationMs: Math.max(1, copy.durationMs),
        startedAtMs: copy.startedAtMs,
        utcOffsetMinutes: 0,
        bookmarksMs: [],
        startedFrom: copy.startedFrom,
      });
      if (killedDuringRecover.delete(id)) return;
      movedFiles.add(fileUri);
      copies.delete(id);
    },
    addListener(
      event: 'onStatus' | 'onStopped' | 'onLiveAudio' | 'onLiveAudioEnded',
      listener: never,
    ) {
      const sets = {
        onStatus: statusListeners,
        onStopped: stoppedListeners,
        onLiveAudio: liveListeners,
        onLiveAudioEnded: endedListeners,
      };
      const set = sets[event] as Set<unknown>;
      set.add(listener);
      return { remove: () => void set.delete(listener) };
    },
    stopLikeNative({ drifted = false } = {}) {
      requireActive('stop');
      const stop: PendingStop = {
        id: status.id as string,
        fileUri: `file:///documents/recordings/${status.id}.m4a`,
        durationMs: Math.max(1, status.elapsedMs),
        startedAtMs,
        utcOffsetMinutes: 0,
        bookmarksMs: [...marks],
        startedFrom,
      };
      stops.push(stop);
      hidden.add(stop.id);
      active = null;
      status = { ...idle };
      marks = [];
      if (drifted) {
        copies.delete(stop.id);
        endedListeners.forEach((listener) => listener({ id: stop.id, reason: 'drifted' }));
      }
      hidden.delete(stop.id);
      stoppedListeners.forEach((listener) => listener(stop));
      emitStatus();
      return stop;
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
      if (status.phase !== 'recording') return;
      status = { ...status, elapsedMs: status.elapsedMs + ms };
      const copy = active && copies.get(active.id);
      if (!active || !copy) return;
      copy.durationMs = status.elapsedMs;
      const target = Math.floor(status.elapsedMs / LIVE_STEP_MS) * LIVE_STEP_MS;
      while (active?.id === copy.id && active.readyMs < target) {
        active.readyMs += LIVE_STEP_MS;
        const audio = liveAudio() as LiveAudio;
        liveListeners.forEach((listener) => listener({ ...audio }));
      }
    },
    endLiveCopy(reason) {
      if (!active) return;
      const ended = { id: active.id, reason };
      copies.delete(active.id);
      active = null;
      endedListeners.forEach((listener) => listener({ ...ended }));
    },
    kill() {
      statusListeners.clear();
      stoppedListeners.clear();
      liveListeners.clear();
      endedListeners.clear();
      active = null;
      status = { ...idle };
      marks = [];
    },
    killDuringRecover(id) {
      killedDuringRecover.add(id);
    },
    movedFiles,
    failNext(method, error) {
      failures.set(method, error);
    },
  };
  return fake;
}
