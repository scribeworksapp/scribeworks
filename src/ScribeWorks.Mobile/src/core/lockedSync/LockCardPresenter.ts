import type { CardPayload, ScheduleReason, WidgetSnapshot } from '../../../modules/lock-card';
import type { LocalRecording } from '../recordings/types';

export interface PresenterContext {
  platform: 'android' | 'ios';
  useMobileData: boolean;
  serverHost: string | null;
  signedIn: boolean;
  hot: boolean;
  battery: number;
  charging: boolean;
  budgetUsed: boolean;
  // Recordings the person let go out over mobile data, just this once.
  mobileDataOnce: ReadonlySet<string>;
}

// working: transcribing, uploading, or paused because the phone is hot (the window stays open). waiting: Wi-Fi, server,
// approval, battery, budget used or signed out. done: nothing is left.
export type LockedSyncPhase = 'working' | 'waiting' | 'done';

export interface PresenterResult {
  phase: LockedSyncPhase;
  card: CardPayload | null;
  schedule: { reason: ScheduleReason; delayMs: number } | null;
  widget: WidgetSnapshot;
}

// The words, counts and percentages of every lock-screen surface. Text is stage, counts and a percentage only.
export interface LockCardPresenter {
  present(rows: readonly LocalRecording[], ctx: PresenterContext): PresenterResult;
}
