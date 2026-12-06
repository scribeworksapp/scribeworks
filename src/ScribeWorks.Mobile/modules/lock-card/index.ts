// The lock-card native module (the recorder and its lock-screen card). Import it from here, never `requireNativeModule`.
export type {
  LockCardNative,
  PendingStop,
  RecorderPhase,
  RecorderStatus,
} from './src/LockCard.types';
export { lockCardNative } from './src/LockCardModule';
