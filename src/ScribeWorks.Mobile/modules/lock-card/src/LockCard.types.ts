export type RecorderPhase = 'idle' | 'recording' | 'paused';

export interface RecorderStatus {
  phase: RecorderPhase;
  // The recording's id (a UUID made by native at start); null when idle.
  id: string | null;
  // Recorded time, pauses excluded; 0 when idle.
  elapsedMs: number;
  // Current input level in dBFS (-160..0); null when idle or paused.
  meteringDb: number | null;
  bookmarkCount: number;
}

// One stopped recording that JS has not saved yet. Native writes it before stop() resolves or onStopped fires.
export interface PendingStop {
  id: string;
  // file:// URI of <documents>/recordings/<id>.m4a (Android filesDir, iOS Documents).
  fileUri: string;
  // Pauses excluded, >= 1.
  durationMs: number;
  // Wall-clock epoch ms at start.
  startedAtMs: number;
  // The phone's UTC offset at start, e.g. 420 for +07:00.
  utcOffsetMinutes: number;
  // Offsets into the recording (pauses excluded), ascending, at most 1000.
  bookmarksMs: number[];
}

export interface LockCardNative {
  // Rejects if already recording, or if the recorder or the card can't start.
  start(): Promise<RecorderStatus>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  // Ignored (no error) once 1000 marks exist.
  bookmark(): Promise<void>;
  // The same path as the card's Stop.
  stop(): Promise<PendingStop>;
  // Stops, deletes the file, writes no pending stop.
  discard(): Promise<void>;
  // Synchronous.
  getStatus(): RecorderStatus;
  pendingStops(): Promise<PendingStop[]>;
  // Removes it from the file; unknown ids are ignored.
  ackStop(id: string): Promise<void>;
  // Android: notifications allowed for the app; iOS 17+: Live Activities allowed; iOS < 17: false.
  cardsEnabled(): Promise<boolean>;
  addListener(event: 'onStatus', listener: (status: RecorderStatus) => void): { remove(): void };
  addListener(event: 'onStopped', listener: (stop: PendingStop) => void): { remove(): void };
}
