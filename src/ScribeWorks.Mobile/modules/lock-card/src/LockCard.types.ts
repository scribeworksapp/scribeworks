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

// How a recording began. 'lockScreen' = from the Android tile, the iPhone control, Siri or the Action button, locked or
// not; 'app' = the in-app Record button.
export type StartedFrom = 'app' | 'lockScreen';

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
  // A stop written before this field existed reads as 'app'.
  startedFrom: StartedFrom;
}

export interface LockStartStatus {
  // The setting as native stores it (Android SharedPreferences, iOS App Group defaults).
  enabled: boolean;
  // Android: true. iOS: 18.0 and later.
  supported: boolean;
  // Android: true after the tile was added, false after it was removed or by default. iOS: null.
  tileAdded: boolean | null;
  // Android: true while the Record app-list entry (an activity-alias) is enabled. iOS: null.
  recordEntry: boolean | null;
}

export type AddTileResult = 'added' | 'alreadyAdded' | 'notAdded' | 'unsupported';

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
  // Also refreshes the tile (Android) and reloads the controls (iOS).
  setLockStartEnabled(enabled: boolean): Promise<void>;
  lockStartStatus(): Promise<LockStartStatus>;
  // Android: shows or hides the Record app-list entry without killing the app. iOS: resolves and does nothing.
  setRecordEntryEnabled(enabled: boolean): Promise<void>;
  // Android 13+: the system's add-tile prompt; otherwise 'unsupported'.
  requestAddTile(): Promise<AddTileResult>;
  addListener(event: 'onStatus', listener: (status: RecorderStatus) => void): { remove(): void };
  addListener(event: 'onStopped', listener: (stop: PendingStop) => void): { remove(): void };
}
