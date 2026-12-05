// What the Android BackgroundCopy module exposes. iOS has no native module (see src/plaud/background/iosBackgroundScan.ts).
export interface BackgroundCopyNative {
  // Starts a BLE scan whose results go to a PendingIntent, for these serials. Replaces the earlier scan.
  registerScan(serials: string[]): Promise<void>;
  unregisterScan(): Promise<void>;
  // Updates the foreground notification. total 0 shows no progress bar.
  showProgress(text: string, done: number, total: number): void;
  stopService(): void;
}
