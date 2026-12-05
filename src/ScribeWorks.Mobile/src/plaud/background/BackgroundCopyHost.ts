// The Plaud service UUID (16-bit 0x504C) and the task name the Android service starts. Both sides must agree.
export const PLAUD_SERVICE_UUID = '0000504c-0000-1000-8000-00805f9b34fb';
export const BACKGROUND_COPY_TASK = 'ScribeWorksBackgroundCopy';

// What the background copy needs from the platform. Android is the native module (a foreground service plus a BLE scan
// PendingIntent). iOS is a service-filtered BLE scan that state restoration brings back.
export interface BackgroundCopyHost {
  // Wake the app when one of these serials comes into range. Replaces the earlier registration.
  registerScan(serials: string[]): Promise<void>;
  unregisterScan(): Promise<void>;
  // The notification text and progress while a copy runs. A no-op where there is no notification.
  showProgress(text: string, done: number, total: number): void;
  stopService(): void;
}
