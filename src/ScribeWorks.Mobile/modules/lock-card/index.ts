// The lock-card native module (the recorder and its lock-screen card). Import it from here, never `requireNativeModule`.
export type {
  AddTileResult,
  LiveAudio,
  LiveAudioEnd,
  LiveAudioEnded,
  LiveCopy,
  LockCardNative,
  LockStartStatus,
  PendingStop,
  RecorderPhase,
  RecorderStatus,
  StartedFrom,
} from './src/LockCard.types';
export { lockCardNative } from './src/LockCardModule';

// The LockedSync module: background windows for syncing while the phone is locked.
export type {
  ActionEvent,
  CardActionId,
  CardPayload,
  LockedSyncEvents,
  LockedSyncNative,
  ScheduleReason,
  ThermalEvent,
  WidgetSnapshot,
  WidgetWaiting,
  WindowCloseReason,
  WindowEvent,
  WindowKind,
} from './src/LockedSync.types';
export { lockedSyncNative } from './src/LockedSyncModule';
