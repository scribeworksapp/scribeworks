import { createSetupStore } from './setupStore';
import type { SetupState, SetupStore, StepId } from './types';

const finishedSteps: StepId[] = [
  'welcome',
  'languages',
  'speech-model',
  'permissions',
  'upload',
  'done',
  'cleanup',
  'speakers',
  'vocabulary',
  'quick-start',
  'when-it-runs',
];

// A finished setup: seen, every core and optional step done. No existing screen or scenario shows the card or the
// wizard unless it seeds another state (K3).
export function finishedSetupState(): SetupState {
  return {
    seen: true,
    steps: Object.fromEntries(finishedSteps.map((id) => [id, 'done'])),
    stoppedAt: null,
    cardDismissed: false,
    testRecordingId: null,
  };
}

export function createFakeSetupStore(initial?: Partial<SetupState>): SetupStore {
  return createSetupStore({ initial: { ...finishedSetupState(), ...initial } });
}
