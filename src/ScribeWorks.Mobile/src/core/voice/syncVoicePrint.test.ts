import { describe, expect, it } from 'vitest';
import { createFakeVoicePrintStore } from './fakeVoicePrintStore';
import { createFakeVoiceProfileApi } from './fakeVoiceProfileApi';
import { encodePrint } from './printCodec';
import { syncVoicePrint } from './syncVoicePrint';
import type { PhoneVoiceProfile, StoredPrint } from './types';

const now = () => '2026-12-10T12:00:00.000Z';
const daysAgo = (days: number) =>
  new Date(Date.parse(now()) - days * 24 * 60 * 60 * 1000).toISOString();

const values = [0.25, -0.5, 0.75, 0.125];
const ready: PhoneVoiceProfile = {
  state: 'ready',
  version: 'v2',
  modelSha: 'sha',
  dim: 4,
  print: encodePrint(values),
  matchAt: 0.5,
  marginAt: 0.1,
};
const held = (syncedAt: string, version = 'v1'): StoredPrint => ({
  version,
  modelSha: 'sha',
  dim: 4,
  print: [1, 0, 0, 0],
  matchAt: 0.4,
  marginAt: 0.2,
  syncedAt,
});

describe('syncVoicePrint', () => {
  it('sends the held version as have', async () => {
    const api = createFakeVoiceProfileApi({ phoneResult: ready });
    await syncVoicePrint({ api, store: createFakeVoicePrintStore(held(daysAgo(1))), now });
    await syncVoicePrint({ api, store: createFakeVoicePrintStore(), now });
    expect(api.phoneHaves).toEqual(['v1', null]);
  });

  it('ready with a new version decodes and saves it', async () => {
    const store = createFakeVoicePrintStore(held(daysAgo(1)));
    await syncVoicePrint({ api: createFakeVoiceProfileApi({ phoneResult: ready }), store, now });
    expect(await store.load()).toEqual({
      version: 'v2',
      modelSha: 'sha',
      dim: 4,
      print: values,
      matchAt: 0.5,
      marginAt: 0.1,
      syncedAt: now(),
    });
  });

  it('ready with the same version only touches syncedAt', async () => {
    const before = held(daysAgo(3), 'v2');
    const store = createFakeVoicePrintStore(before);
    await syncVoicePrint({ api: createFakeVoiceProfileApi({ phoneResult: ready }), store, now });
    expect(await store.load()).toEqual({ ...before, syncedAt: now() });
  });

  it('none clears the print', async () => {
    const store = createFakeVoicePrintStore(held(daysAgo(1)));
    const phoneResult: PhoneVoiceProfile = { ...ready, state: 'none', version: null, print: null };
    await syncVoicePrint({ api: createFakeVoiceProfileApi({ phoneResult }), store, now });
    expect(await store.load()).toBeNull();
  });

  it('off clears the print', async () => {
    const store = createFakeVoicePrintStore(held(daysAgo(1)));
    const phoneResult: PhoneVoiceProfile = { ...ready, state: 'off', version: null, print: null };
    await syncVoicePrint({ api: createFakeVoiceProfileApi({ phoneResult }), store, now });
    expect(await store.load()).toBeNull();
  });

  it('a failed request keeps a copy synced 29 days ago', async () => {
    const before = held(daysAgo(29));
    const store = createFakeVoicePrintStore(before);
    const api = createFakeVoiceProfileApi();
    api.failNext('phoneProfile', 'offline');
    await syncVoicePrint({ api, store, now });
    expect(await store.load()).toEqual(before);
  });

  it('a failed request clears a copy synced 31 days ago', async () => {
    const store = createFakeVoicePrintStore(held(daysAgo(31)));
    const api = createFakeVoiceProfileApi();
    api.failNext('phoneProfile', 'offline');
    await syncVoicePrint({ api, store, now });
    expect(await store.load()).toBeNull();
  });

  it("an unknown state keeps the phone's voice print", async () => {
    const api = createFakeVoiceProfileApi({
      phoneResult: { ...ready, state: 'unknown', version: null, print: null },
    });
    const store = createFakeVoicePrintStore(held(daysAgo(1)));
    await syncVoicePrint({ api, store, now });
    expect(await store.load()).toEqual(held(daysAgo(1)));
  });

  it("an unknown state doesn't reset the age of the voice print", async () => {
    const api = createFakeVoiceProfileApi({
      phoneResult: { ...ready, state: 'unknown', version: null, print: null },
    });
    const store = createFakeVoicePrintStore(held(daysAgo(5)));
    await syncVoicePrint({ api, store, now });
    expect((await store.load())?.syncedAt).toBe(daysAgo(5));
  });
});
