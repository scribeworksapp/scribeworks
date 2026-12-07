import type { AddTileResult, LockStartStatus } from '../../../modules/lock-card';

export interface LockStartReadiness extends LockStartStatus {
  // From MicPermissionPort.get(): 'ask' = not granted yet but the system will still ask.
  mic: 'allowed' | 'ask' | 'denied';
  // CardPermission.enabled(): notifications (Android) or Live Activities (iPhone).
  cards: boolean;
  // Platform.OS in the real one; the screen picks P11 or P13 from it, so a scenario can show either.
  platform: 'android' | 'ios';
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
}
