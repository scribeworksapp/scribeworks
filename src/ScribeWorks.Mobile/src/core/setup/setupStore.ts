import type { SetupState, SetupStore, StepId } from './types';

export const emptySetupState: SetupState = {
  seen: false,
  steps: {},
  stoppedAt: null,
  cardDismissed: false,
  testRecordingId: null,
};

// D23: a state saved before Languages and Speech model were two steps holds one outcome, for both.
export function migrateSetupState(saved: SetupState): SetupState {
  const { languages, 'speech-model': speechModel } = saved.steps;
  if (languages === undefined || speechModel !== undefined) return saved;
  return { ...saved, steps: { ...saved.steps, 'speech-model': languages } };
}

export interface SetupStoreOptions {
  initial: SetupState;
  // The first load: resolves the state to start from (a stored one, or one worked out from the session).
  open?: () => Promise<SetupState>;
  // Called with the new state after each change.
  persist?: (state: SetupState) => Promise<void>;
}

// One implementation for the stored store and the fake, so they behave the same. `get()` returns the same object until
// something changes (it feeds useSyncExternalStore).
export function createSetupStore(options: SetupStoreOptions): SetupStore {
  let state = options.initial;
  const listeners = new Set<() => void>();
  const ready = (options.open?.() ?? Promise.resolve(state)).then((opened) => {
    state = opened;
    listeners.forEach((l) => l());
    return state;
  });

  async function change(update: (current: SetupState) => SetupState): Promise<void> {
    await ready;
    state = update(state);
    listeners.forEach((l) => l());
    await options.persist?.(state);
  }

  return {
    get: () => state,
    load: () => ready,
    markSeen: () => change((s) => ({ ...s, seen: true })),
    setStep: (id: StepId, outcome) =>
      change((s) => ({
        ...s,
        steps: { ...s.steps, [id]: outcome },
      })),
    stop: (at) => change((s) => ({ ...s, stoppedAt: at })),
    dismissCard: () => change((s) => ({ ...s, cardDismissed: true })),
    restoreCard: () => change((s) => ({ ...s, cardDismissed: false })),
    setTestRecording: (id) => change((s) => ({ ...s, testRecordingId: id })),
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
