// Setup state and the card rule's inputs (K3). Pure types: nothing here reads the phone.
export type CoreStepId =
  'welcome' | 'languages' | 'speech-model' | 'permissions' | 'upload' | 'done';
export type AdminStepId = 'ai-provider' | 'who-can-join';
export type OptionalStepId = 'cleanup' | 'speakers' | 'vocabulary' | 'quick-start' | 'when-it-runs';
export type StepId = CoreStepId | AdminStepId | OptionalStepId;

export type StepOutcome = 'done' | 'skipped';

export interface SetupState {
  // Stored on the phone, not the account: a new phone gets the wizard again (S1).
  seen: boolean;
  steps: Partial<Record<StepId, StepOutcome>>;
  // The step on screen when the person stopped early (P9).
  stoppedAt: StepId | null;
  cardDismissed: boolean;
  testRecordingId: string | null;
}

export interface SetupFacts {
  isAdmin: boolean;
  platform: 'android' | 'ios';
  modelReady: boolean;
  modelFailed: boolean;
  // The selected model was never downloaded: not ready, not downloading, not failed.
  modelMissing: boolean;
  micAllowed: boolean;
  // Any recording language is on.
  languageSet: boolean;
  // A recording made now is transcribed by the server, so this phone needs no speech model. Absent counts as false.
  serverTranscribes?: boolean;
  // Null for a member, or when the admin setup call failed: no admin steps.
  adminSteps: { aiProvider: boolean; whoCanJoin: boolean } | null;
}

export interface CardItem {
  step: StepId | 'model-retry';
  recommended: boolean;
}

export interface SetupStore {
  get(): SetupState;
  load(): Promise<SetupState>;
  markSeen(): Promise<void>;
  setStep(id: StepId, outcome: StepOutcome): Promise<void>;
  stop(at: StepId): Promise<void>;
  dismissCard(): Promise<void>;
  restoreCard(): Promise<void>;
  setTestRecording(id: string): Promise<void>;
  // Called after every change.
  subscribe(listener: () => void): () => void;
}
