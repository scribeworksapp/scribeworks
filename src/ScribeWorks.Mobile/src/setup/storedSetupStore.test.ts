import { describe, expect, it } from 'vitest';
import { emptySetupState } from '../core/setup/setupStore';
import type { SetupState } from '../core/setup/types';
import { createStoredSetupStore, type SetupStatePort } from './storedSetupStore';

function memoryPort(initial: SetupState | null = null) {
  let saved = initial;
  const port: SetupStatePort = {
    load: async () => saved,
    save: async (s) => void (saved = s),
  };
  return port;
}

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
