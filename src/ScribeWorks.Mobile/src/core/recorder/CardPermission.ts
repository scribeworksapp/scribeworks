export interface CardPermission {
  // Whether the lock-screen card can show: lockCardNative().cardsEnabled().
  enabled(): Promise<boolean>;
  // Asks once per install (Android 13+ POST_NOTIFICATIONS through PermissionsAndroid). iOS has no prompt: returns enabled().
  askOnce(): Promise<boolean>;
  openSettings(): Promise<void>;
}
