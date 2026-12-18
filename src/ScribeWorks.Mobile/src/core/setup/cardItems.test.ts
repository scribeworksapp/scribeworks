import { describe, expect, it } from 'vitest';
import { cardItems } from './cardItems';
import { createFakeSetupStore, finishedSetupState } from './fakeSetupStore';
import { emptySetupState } from './setupStore';
import type { SetupFacts, SetupState } from './types';

const facts: SetupFacts = {
  isAdmin: false,
  platform: 'android',
  modelReady: true,
  modelFailed: false,
  modelMissing: false,
  micAllowed: true,
  languageSet: true,
  adminSteps: null,
};

const ran = (steps: SetupState['steps'], extra: Partial<SetupState> = {}): SetupState => ({
  ...emptySetupState,
  seen: true,
  steps: {
    welcome: 'done',
    languages: 'done',
    'speech-model': 'done',
    permissions: 'done',
    upload: 'done',
    done: 'done',
    ...steps,
  },
  ...extra,
});
const optional = [
  { step: 'cleanup', recommended: false },
  { step: 'speakers', recommended: false },
  { step: 'vocabulary', recommended: false },
  { step: 'quick-start', recommended: false },
];

describe('cardItems', () => {
  it('FakeStoreDefaultsToAFinishedSetup', async () => {
    const state = createFakeSetupStore().get();
    expect(state).toEqual(finishedSetupState());
    expect(state.seen).toBe(true);
    expect(cardItems(state, facts)).toEqual([]);
  });

  it('CardListsSkippedCoreStepsFirstAsRecommended', () => {
    expect(cardItems(ran({ permissions: 'skipped' }), facts)).toEqual([
      { step: 'permissions', recommended: true },
      ...optional,
    ]);
    // Stopped early (S3): the step on screen and those after it, in order.
    const stopped = ran(
      { permissions: undefined, upload: undefined, done: undefined },
      { stoppedAt: 'permissions' },
    );
    expect(cardItems(stopped, facts).slice(0, 2)).toEqual([
      { step: 'permissions', recommended: true },
      { step: 'upload', recommended: true },
    ]);
    // A skipped admin step is listed too.
    const admin: SetupFacts = { ...facts, adminSteps: { aiProvider: true, whoCanJoin: true } };
    expect(cardItems(ran({ 'ai-provider': 'skipped', 'who-can-join': 'done' }), admin)[0]).toEqual({
      step: 'ai-provider',
      recommended: true,
    });
  });

  it('CompletingTheStoppedStepKeepsTheStepsAfterIt', async () => {
    const store = createFakeSetupStore({
      ...emptySetupState,
      seen: true,
      steps: { welcome: 'done' },
    });
    await store.stop('languages');
    await store.setStep('languages', 'done');
    expect(store.get().stoppedAt).toBe('languages');
    expect(cardItems(store.get(), facts).slice(0, 3)).toEqual([
      { step: 'speech-model', recommended: true },
      { step: 'permissions', recommended: true },
      { step: 'upload', recommended: true },
    ]);
  });

  it('StoppingAtTheSpeechModelStepListsItAndWhatFollows', () => {
    const stopped = ran(
      { 'speech-model': undefined, permissions: undefined, upload: undefined, done: undefined },
      { stoppedAt: 'speech-model' },
    );
    expect(cardItems(stopped, facts).slice(0, 3)).toEqual([
      { step: 'speech-model', recommended: true },
      { step: 'permissions', recommended: true },
      { step: 'upload', recommended: true },
    ]);
  });

  it('CardAddsModelRetryWhenTheDownloadFailed', () => {
    const items = cardItems(ran({ languages: 'skipped' }), {
      ...facts,
      modelReady: false,
      modelFailed: true,
    });
    expect(items.slice(0, 2)).toEqual([
      { step: 'model-retry', recommended: true },
      { step: 'languages', recommended: true },
    ]);
    expect(cardItems(ran({}), { ...facts, modelFailed: true })[0]).toEqual({
      step: 'model-retry',
      recommended: true,
    });
  });

  it('AModelNotDownloadedGoesFirstOnTheCard', () => {
    const missing = { ...facts, modelReady: false, modelMissing: true };
    expect(cardItems(ran({}), missing)[0]).toEqual({ step: 'model-retry', recommended: true });
    // The speech model step not finished: nothing says the person chose a model, so no Download row. The Languages
    // step has no say in it.
    expect(cardItems(ran({ 'speech-model': 'skipped' }), missing).map((i) => i.step)).not.toContain(
      'model-retry',
    );
    expect(cardItems(ran({ languages: 'skipped' }), missing)[0]).toEqual({
      step: 'model-retry',
      recommended: true,
    });
  });

  it('ADownloadingModelAddsNothing', () => {
    const downloading = { ...facts, modelReady: false, modelMissing: false, modelFailed: false };
    expect(cardItems(ran({}), downloading).map((i) => i.step)).not.toContain('model-retry');
  });

  it('AnExistingInstallWithNoModelListsTheSpeechModelStep', () => {
    const existing: SetupState = { ...emptySetupState, seen: true };
    expect(cardItems(existing, { ...facts, modelReady: false, modelMissing: true })).toEqual([
      { step: 'speech-model', recommended: true },
    ]);
  });

  it('CardForAnExistingInstallListsOnlyUnsetCoreSteps', () => {
    const existing: SetupState = { ...emptySetupState, seen: true };
    expect(cardItems(existing, facts)).toEqual([]);
    expect(cardItems(existing, { ...facts, modelReady: false })).toEqual([
      { step: 'speech-model', recommended: true },
    ]);
    expect(cardItems(existing, { ...facts, languageSet: false, micAllowed: false })).toEqual([
      { step: 'languages', recommended: true },
      { step: 'permissions', recommended: true },
    ]);
    // Finishing one step from the card does not make it a wizard run (S2).
    const permissionsDone: SetupState = { ...existing, steps: { permissions: 'done' } };
    expect(cardItems(permissionsDone, { ...facts, languageSet: false, micAllowed: true })).toEqual([
      { step: 'languages', recommended: true },
    ]);
    const languagesDone: SetupState = { ...existing, steps: { languages: 'done' } };
    expect(cardItems(languagesDone, facts)).toEqual([]);
    const modelDone: SetupState = { ...existing, steps: { 'speech-model': 'done' } };
    expect(cardItems(modelDone, { ...facts, modelReady: false })).toEqual([]);
    // A phone that has not seen the wizard yet shows no card.
    expect(cardItems(emptySetupState, { ...facts, micAllowed: false })).toEqual([]);
  });

  it('CardKeepsPermissionsWhenMicDenied', () => {
    expect(cardItems(ran({}), { ...facts, micAllowed: false })).toEqual([
      { step: 'permissions', recommended: true },
      ...optional,
    ]);
    // Skipped and denied: one item, not two.
    const items = cardItems(ran({ permissions: 'skipped' }), { ...facts, micAllowed: false });
    expect(items.filter((i) => i.step === 'permissions')).toHaveLength(1);
  });

  it('CardIgnoresDismissed', () => {
    const state = ran({ cleanup: 'done' });
    expect(cardItems({ ...state, cardDismissed: true }, facts)).toEqual(cardItems(state, facts));
    expect(cardItems({ ...state, cardDismissed: true }, facts)).not.toEqual([]);
  });

  it('DoneStepsDropOffTheCard', () => {
    const items = cardItems(
      ran({ cleanup: 'done', speakers: 'done', 'when-it-runs': 'skipped' }),
      facts,
    );
    expect(items).toEqual([
      { step: 'vocabulary', recommended: false },
      { step: 'quick-start', recommended: false },
    ]);
    expect(
      cardItems(
        ran({ cleanup: 'done', speakers: 'done', vocabulary: 'done', 'quick-start': 'done' }),
        facts,
      ),
    ).toEqual([]);
    // A skipped optional step stays.
    expect(cardItems(ran({ cleanup: 'skipped' }), facts).map((i) => i.step)).toContain('cleanup');
  });
});

describe('cardItems while the server transcribes', () => {
  const server = { ...facts, serverTranscribes: true };

  it('CardAsksForNoModelWhenTheDownloadFailed', () => {
    const failed = { ...facts, modelReady: false, modelFailed: true };
    expect(cardItems(ran({}), failed)[0]).toEqual({ step: 'model-retry', recommended: true });
    expect(cardItems(ran({}), { ...failed, serverTranscribes: true })).toEqual(optional);
  });

  it('CardAsksForNoModelWhenTheWizardEndedWithoutOne', () => {
    const missing = { ...facts, modelReady: false, modelMissing: true };
    expect(cardItems(ran({}), missing)[0]).toEqual({ step: 'model-retry', recommended: true });
    expect(cardItems(ran({}), { ...missing, serverTranscribes: true })).toEqual(optional);
  });

  it('CardDropsTheSpeechModelStepOfAnExistingInstallAndOfASkippedWizardStep', () => {
    const unset = { ...facts, modelReady: false };
    const existing = { ...emptySetupState, seen: true };
    expect(cardItems(existing, unset).map((i) => i.step)).toContain('speech-model');
    expect(cardItems(existing, { ...unset, serverTranscribes: true })).toEqual([]);
    const skipped = ran({ 'speech-model': 'skipped' });
    expect(cardItems(skipped, unset).map((i) => i.step)).toContain('speech-model');
    expect(cardItems(skipped, { ...unset, serverTranscribes: true })).toEqual(optional);
  });

  it('CardKeepsEveryOtherItem', () => {
    expect(cardItems(ran({ permissions: 'skipped' }), server)).toEqual([
      { step: 'permissions', recommended: true },
      ...optional,
    ]);
  });
});
