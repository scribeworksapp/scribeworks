export interface CardPermission {
  // Whether the lock-screen card can show: lockCardNative().cardsEnabled().
  enabled(): Promise<boolean>;
  // Asks once per install (Android 13+ POST_NOTIFICATIONS through PermissionsAndroid). iOS has no prompt: returns enabled().
  askOnce(): Promise<boolean>;
  // True while askOnce() would still show the system's question, so an off switch is not yet a refusal.
  willAsk(): Promise<boolean>;
  openSettings(): Promise<void>;
}
