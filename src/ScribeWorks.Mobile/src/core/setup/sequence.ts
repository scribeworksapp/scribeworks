import type { SetupFacts, SetupState, StepId } from './types';

// The wizard's steps in order. The admin steps come after Upload and privacy, only when the facts say so (S7).
export function coreSequence(facts: SetupFacts): StepId[] {
  const steps: StepId[] = ['welcome', 'languages', 'speech-model', 'permissions', 'upload'];
  if (facts.adminSteps?.aiProvider) steps.push('ai-provider');
  if (facts.adminSteps?.whoCanJoin) steps.push('who-can-join');
  steps.push('done');
  return steps;
}

// The wizard opens straight after sign-in, once per phone (D2).
export function shouldOpenWizard(state: SetupState, signedIn: boolean): boolean {
  return signedIn && !state.seen;
}
