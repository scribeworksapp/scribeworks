// The JS-to-native surface of the LockedSync Expo module: the background windows that keep the sync pipeline running
// while the phone is locked. The words on the card come from JS; native only shows them.

export type CardActionId = 'use_mobile_data' | 'try_again';

// What a lock-screen surface shows. Stage, counts and a percentage only, never a title, a person or transcript text.
export interface CardPayload {
  title: string;
  text: string;
  // 0 to 1, or null for no bar.
  progress: number | null;
  ongoing: boolean;
  action: { id: CardActionId; label: string } | null;
}

export interface WidgetSnapshot {
  toSync: number;
  // ISO 8601, or null before the first sync.
  lastSyncAt: string | null;
  // Why the sync is waiting, or null (or absent) when it is not.
  waiting?: WidgetWaiting | null;
}

export type WidgetWaiting = 'wifi' | 'network' | 'charging' | 'signIn' | 'approval' | 'later';

export type WindowKind = 'service' | 'worker' | 'continued';
export type WindowCloseReason = 'done' | 'budget' | 'expired' | 'stopped' | 'limit';
export type ScheduleReason = 'wifi' | 'network' | 'charging' | 'later';

export interface WindowEvent {
  state: 'open' | 'closed';
  kind: WindowKind;
  reason?: WindowCloseReason;
}

export interface ActionEvent {
  id: CardActionId;
}

export interface ThermalEvent {
  hot: boolean;
}

export interface LockedSyncEvents {
  window: WindowEvent;
  action: ActionEvent;
  thermal: ThermalEvent;
}

export interface LockedSyncNative {
  // Opens a window. Android starts the dataSync service showing `card`; iOS 26+ submits a continued-processing task now
  // (the app must be in front). Resolves true once the window is open, false when the system refuses or is too old.
  begin(card: CardPayload): Promise<boolean>;
  // iOS only (no-op on Android): while the app is in front, the card it wants if work is left; native submits that task
  // when the app resigns active. null disarms.
  arm(card: CardPayload | null): void;
  // Updates the open window: the Android notification, or the iOS task's title, subtitle and progress.
  update(card: CardPayload): void;
  // Closes whatever window is open (also fine with none). Android: a non-null card is posted non-ongoing and removed after
  // lingerMs (0 keeps it until swiped), null removes it. iOS: the task completes with success. Emits `closed` only if a
  // window was open.
  end(card: CardPayload | null, lingerMs: number): void;
  // Android only (no-op on iOS): one unique WorkManager window.
  schedule(reason: ScheduleReason, delayMs: number): void;
  // iOS only (no-op on Android): the App Group JSON file, then a timeline reload.
  writeWidget(snapshot: WidgetSnapshot): void;
  cardAllowed(): Promise<boolean>;
  openCardSettings(): void;
  isHot(): boolean;
  continuedSupported(): boolean;
  // Android only (not exported on iOS, so check before calling): whether the app is exempt from battery optimisation.
  isIgnoringBatteryOptimizations?(): boolean;
  // Android only: opens the system's battery-optimisation list, or the app's details page when that is unavailable.
  openBatteryOptimizationSettings?(): void;
  // Android queues events until the first listener attaches, then flushes them.
  addListener<E extends keyof LockedSyncEvents>(
    event: E,
    listener: (payload: LockedSyncEvents[E]) => void,
  ): { remove(): void };
}
