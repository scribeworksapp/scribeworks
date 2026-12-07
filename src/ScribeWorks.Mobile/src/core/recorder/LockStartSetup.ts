import type { AddTileResult, LockStartStatus } from '../../../modules/lock-card';
import type { PhoneMaker } from './phoneShortcuts';

export interface LockStartReadiness extends LockStartStatus {
  // From MicPermissionPort.get(): 'ask' = not granted yet but the system will still ask.
  mic: 'allowed' | 'ask' | 'denied';
  // CardPermission.enabled(): notifications (Android) or Live Activities (iPhone).
  cards: boolean;
  // Platform.OS in the real one; the screen picks P11 or P13 from it, so a scenario can show either.
  platform: 'android' | 'ios';
  // From the phone's maker name (expo-device); 'other' when unknown.
  maker: PhoneMaker;
  // iPhone: true on a model with an Action button. Android: null.
  actionButton: boolean | null;
}

// What the lock-screen start setup page (P11 on Android, P13 on iPhone) reads and does.
export interface LockStartSetup {
  readiness(): Promise<LockStartReadiness>;
  setEnabled(enabled: boolean): Promise<void>;
  // MicPermissionPort.request(); when the system can't ask again, opens the app's settings page.
  requestMic(): Promise<void>;
  // CardPermission.askOnce(), then the app's settings page when it is still off.
  requestCards(): Promise<void>;
  requestAddTile(): Promise<AddTileResult>;
  // Android: shows or hides the Record app-list entry. Rejects when the native call fails.
  setRecordEntry(enabled: boolean): Promise<void>;
  // Android: opens the Settings app; rejects when the intent fails. iPhone: resolves and does nothing.
  openButtonSettings(): Promise<void>;
}
