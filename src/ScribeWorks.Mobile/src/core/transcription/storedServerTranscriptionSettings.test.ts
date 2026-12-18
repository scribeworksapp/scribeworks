import { describe, expect, it } from 'vitest';
import type { ServerTranscriptionSettingsValue } from './ServerTranscriptionSettings';
import { createStoredServerTranscriptionSettings } from './storedServerTranscriptionSettings';

describe('server transcription settings', () => {
  it('are off with no model and no consent until the person says otherwise', async () => {
    const saved: ServerTranscriptionSettingsValue[] = [];
    const store = createStoredServerTranscriptionSettings({
      load: async () => null,
      save: async (value) => void saved.push(value),
    });
    await store.ready;
    expect(store.get()).toEqual({ on: false, model: null, consented: [] });

    await store.set({ on: true, model: 'local/x' });

    expect(store.get()).toEqual({ on: true, model: 'local/x', consented: [] });
    expect(saved).toEqual([{ on: true, model: 'local/x', consented: [] }]);
  });

  it('reads what was saved, filling in what an older file lacks', async () => {
    const store = createStoredServerTranscriptionSettings({
      load: async () => ({ on: true }),
      save: async () => undefined,
    });
    await store.ready;
    expect(store.get()).toEqual({ on: true, model: null, consented: [] });
  });
});
