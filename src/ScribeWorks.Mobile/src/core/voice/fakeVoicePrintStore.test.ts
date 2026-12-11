import { describe, expect, it } from 'vitest';
import { createFakeVoicePrintStore } from './fakeVoicePrintStore';
import type { StoredPrint } from './types';

const print: StoredPrint = {
  version: 'v1',
  modelSha: 'abc',
  dim: 2,
  print: [0.6, 0.8],
  matchAt: 0.5,
  marginAt: 0.1,
  syncedAt: '2026-12-01T00:00:00Z',
};

describe('fakeVoicePrintStore', () => {
  it('saves, loads and clears', async () => {
    const store = createFakeVoicePrintStore();
    expect(await store.load()).toBeNull();
    await store.save(print);
    expect(await store.load()).toEqual(print);
    await store.clear();
    expect(await store.load()).toBeNull();
  });
});
