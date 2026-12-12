import { describe, expect, it } from 'vitest';
import { cardItems } from '../core/setup/cardItems';
import { emptySetupState } from '../core/setup/setupStore';
import type { SetupFacts, SetupState } from '../core/setup/types';
import { createStoredSetupStore, type SetupStatePort } from './storedSetupStore';

function memoryPort(initial: SetupState | null = null) {
  let saved = initial;
  const port: SetupStatePort = {
    load: async () => saved,
    save: async (s) => void (saved = s),
  };
  return port;
}

const cardFacts: SetupFacts = {
  isAdmin: false,
  platform: 'android',
  modelReady: true,
  modelFailed: false,
  modelMissing: false,
  micAllowed: true,
  languageSet: true,
  adminSteps: null,
};

describe('storedSetupStore', () => {
  it('ExistingInstallIsMarkedSeen', async () => {
    const existing = createStoredSetupStore(memoryPort(), () => true);
    expect((await existing.load()).seen).toBe(true);
    const fresh = createStoredSetupStore(memoryPort(), () => false);
    expect((await fresh.load()).seen).toBe(false);
  });

  it('the first load saves its answer, so a later session does not change it', async () => {
    const port = memoryPort();
    await createStoredSetupStore(port, () => false).load();
    // The person signs in afterwards; the next launch still has the saved answer.
    expect((await createStoredSetupStore(port, () => true).load()).seen).toBe(false);
  });

  it('StoreRoundTripsThroughTheFile', async () => {
    const port = memoryPort();
    const first = createStoredSetupStore(port, () => false);
    await first.load();
    let notified = 0;
    first.subscribe(() => notified++);
    await first.markSeen();
    await first.setStep('languages', 'done');
    await first.setStep('permissions', 'skipped');
    await first.stop('upload');
    await first.dismissCard();
    await first.setTestRecording('r1');
    expect(notified).toBe(6);

    const second = createStoredSetupStore(port, () => false);
    expect(await second.load()).toEqual({
      seen: true,
      steps: { languages: 'done', permissions: 'skipped' },
      stoppedAt: 'upload',
      cardDismissed: true,
      testRecordingId: 'r1',
    });
    await second.restoreCard();
    await second.setStep('upload', 'done');
    const third = await createStoredSetupStore(port, () => false).load();
    expect(third.cardDismissed).toBe(false);
    expect(third.stoppedAt).toBe('upload');
  });

  const modelMissing = { ...cardFacts, modelReady: false, modelMissing: true };

  it('AnOldFinishedStateLoadsWithBothStepsDoneSoTheCardStaysAway', async () => {
    const port = memoryPort();
    await port.save({
      ...emptySetupState,
      seen: true,
      steps: {
        welcome: 'done',
        languages: 'done',
        permissions: 'done',
        upload: 'done',
        done: 'done',
      },
    });
    const state = await createStoredSetupStore(port, () => true).load();
    expect(state.steps.languages).toBe('done');
    expect(state.steps['speech-model']).toBe('done');
    expect(
      cardItems(state, cardFacts)
        .map((i) => i.step)
        .filter((s) => s === 'languages' || s === 'speech-model' || s === 'model-retry'),
    ).toEqual([]);
  });

  it('AnOldSkippedStateListsBothStepsOnTheCard', async () => {
    const port = memoryPort();
    await port.save({
      ...emptySetupState,
      seen: true,
      steps: {
        welcome: 'done',
        languages: 'skipped',
        permissions: 'done',
        upload: 'done',
        done: 'done',
      },
    });
    const state = await createStoredSetupStore(port, () => true).load();
    expect(state.steps['speech-model']).toBe('skipped');
    expect(cardItems(state, modelMissing).map((i) => i.step)).toEqual(
      expect.arrayContaining(['languages', 'speech-model']),
    );
  });

  it('AnOldStoppedAtLanguagesStateListsBothSteps', async () => {
    const port = memoryPort();
    await port.save({
      ...emptySetupState,
      seen: true,
      steps: { welcome: 'done' },
      stoppedAt: 'languages',
    });
    const state = await createStoredSetupStore(port, () => true).load();
    expect(state.stoppedAt).toBe('languages');
    expect(state.steps['speech-model']).toBeUndefined();
    expect(
      cardItems(state, cardFacts)
        .slice(0, 2)
        .map((i) => i.step),
    ).toEqual(['languages', 'speech-model']);
  });

  it('ANewStateStoppedOnTheSpeechModelStepKeepsItOffered', async () => {
    const port = memoryPort();
    const first = createStoredSetupStore(port, () => false);
    await first.load();
    await first.markSeen();
    await first.setStep('welcome', 'done');
    await first.setStep('languages', 'done');
    await first.stop('speech-model');
    const state = await createStoredSetupStore(port, () => false).load();
    expect(state.steps['speech-model']).toBeUndefined();
    expect('version' in state).toBe(false);
    expect(cardItems(state, cardFacts).map((i) => i.step)).toContain('speech-model');
  });

  it('LanguagesFinishedFromTheCardAloneKeepsTheSpeechModelStepOffered', async () => {
    const port = memoryPort();
    const first = createStoredSetupStore(port, () => true);
    await first.load();
    await first.setStep('languages', 'done');
    const state = await createStoredSetupStore(port, () => true).load();
    expect(state.steps['speech-model']).toBeUndefined();
    expect(cardItems(state, { ...cardFacts, modelReady: false, modelMissing: true })).toEqual([
      { step: 'speech-model', recommended: true },
    ]);
  });

  it('DoesNotOpenTheWizardBeforeTheFileLoads', async () => {
    const store = createStoredSetupStore(memoryPort(), () => true);
    expect(store.get().seen).toBe(true);
    await store.load();
    const fresh = createStoredSetupStore(
      memoryPort({ ...emptySetupState, seen: false }),
      () => true,
    );
    expect(fresh.get().seen).toBe(true);
    expect((await fresh.load()).seen).toBe(false);
  });

  it('get() keeps the same object until something changes', async () => {
    const store = createStoredSetupStore(memoryPort(), () => false);
    await store.load();
    expect(store.get()).toBe(store.get());
    const before = store.get();
    await store.markSeen();
    expect(store.get()).not.toBe(before);
  });
});
