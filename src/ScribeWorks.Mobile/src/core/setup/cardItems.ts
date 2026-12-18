import { coreSequence } from './sequence';
import type { CardItem, OptionalStepId, SetupFacts, SetupState, StepId } from './types';

// Card order for the optional steps; when-it-runs is never listed because its defaults are fine (P7).
const optionalOnCard: readonly OptionalStepId[] = [
  'cleanup',
  'speakers',
  'vocabulary',
  'quick-start',
];
// The steps a person can finish later. Welcome and Done have nothing to finish.
const finishable: readonly StepId[] = [
  'languages',
  'speech-model',
  'permissions',
  'upload',
  'ai-provider',
  'who-can-join',
];

// What the "Finish setting up" card lists (K3). It ignores `cardDismissed`: the card hides itself when dismissed, and
// About & help counts what is left.
export function cardItems(state: SetupState, facts: SetupFacts): CardItem[] {
  if (!state.seen) return [];
  const items: CardItem[] = [];
  const has = (step: CardItem['step']) => items.some((i) => i.step === step);
  const add = (step: CardItem['step'], recommended: boolean) => {
    if (!has(step)) items.push({ step, recommended });
  };

  const sequence = coreSequence(facts);
  const stoppedIndex = state.stoppedAt === null ? -1 : sequence.indexOf(state.stoppedAt);
  // Only the wizard runs these steps; the card can also run languages, the speech model and permissions on its own.
  const ranWizard =
    state.stoppedAt !== null ||
    state.steps.welcome !== undefined ||
    state.steps.upload !== undefined ||
    state.steps.done !== undefined;

  // S4: the download failed, or the wizard finished the speech model step without starting one (no Wi-Fi, "Download
  // now" off), so Retry or Download goes first. An existing install lists the step instead (S2); a downloading model
  // adds nothing.
  if (
    facts.modelFailed ||
    (ranWizard && state.steps['speech-model'] === 'done' && facts.modelMissing)
  )
    items.unshift({ step: 'model-retry', recommended: true });

  if (ranWizard) {
    // S3: skipped steps, the step stopped at and every step after it.
    sequence.forEach((step, index) => {
      if (!finishable.includes(step) || state.steps[step] === 'done') return;
      const skipped = state.steps[step] === 'skipped';
      const afterStop =
        stoppedIndex >= 0 && index >= stoppedIndex && state.steps[step] === undefined;
      if (skipped || afterStop) add(step, true);
    });
  } else {
    // S2: an existing install lists only what is unset on this phone.
    if (state.steps.languages !== 'done' && !facts.languageSet) add('languages', true);
    if (state.steps['speech-model'] !== 'done' && !facts.modelReady && !facts.modelFailed)
      add('speech-model', true);
  }
  // S5: a refused microphone keeps a recommended Permissions item, however the step ended.
  if (!facts.micAllowed) add('permissions', true);

  if (ranWizard) {
    for (const step of optionalOnCard) {
      if (state.steps[step] !== 'done') add(step, false);
    }
  }
  // The phone transcribes only when someone picks that for a recording, so it asks for no model now (D14).
  return facts.serverTranscribes
    ? items.filter((i) => i.step !== 'model-retry' && i.step !== 'speech-model')
    : items;
}
