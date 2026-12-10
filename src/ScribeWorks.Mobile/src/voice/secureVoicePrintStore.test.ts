import { describe, expect, it } from 'vitest';
import type { StoredPrint } from '../core/voice/types';
import type { SecureOptions, SyncSecureStore } from '../session/secureSessionStore';
import { createSecureVoicePrintStore, VOICE_PRINT_KEY } from './secureVoicePrintStore';
import type { VoicePrintMarker } from './voicePrintMarker';

const AFTER_FIRST_UNLOCK = 7;
const options: SecureOptions = { keychainAccessible: AFTER_FIRST_UNLOCK };

const print: StoredPrint = {
  version: '9b2f4c6e8a1d4f3b9c7e5a3d1f0b2c4e',
  modelSha: '53cab20b0000000000000000000000000000000000000000000000000000574b',
  dim: 192,
  print: Array.from({ length: 192 }, (_, i) => Math.fround(Math.sin(i) / 14)),
  matchAt: 0.5,
  marginAt: 0.1,
  syncedAt: '2026-12-10T08:00:00.000Z',
};

// A recording secure store; `locked` makes reads throw as a locked keychain does.
function fixture(options_: { marker?: boolean; item?: string } = {}) {
  const log: string[] = [];
  const optionsSeen: (SecureOptions | undefined)[] = [];
  const items = new Map<string, string>();
  if (options_.item !== undefined) items.set(VOICE_PRINT_KEY, options_.item);
  let locked = false;
  let markerOn = options_.marker ?? false;
  const secure: SyncSecureStore = {
    getItem(key, o) {
      optionsSeen.push(o);
      if (locked) throw new Error('locked');
      return items.get(key) ?? null;
    },
    setItem(key, value, o) {
      optionsSeen.push(o);
      log.push('item:set');
      items.set(key, value);
    },
    async deleteItemAsync(key, o) {
      optionsSeen.push(o);
      log.push('item:delete');
      items.delete(key);
    },
  };
  const marker: VoicePrintMarker = {
    async exists() {
      log.push('marker:exists');
      return markerOn;
    },
    async write() {
      log.push('marker:write');
      markerOn = true;
    },
    async remove() {
      log.push('marker:remove');
      markerOn = false;
    },
  };
  return {
    store: createSecureVoicePrintStore(secure, options, marker),
    log,
    items,
    optionsSeen,
    lock: (on: boolean) => (locked = on),
  };
}

describe('secureVoicePrintStore', () => {
  it('round-trips a 192-float print', async () => {
    const { store } = fixture();
    await store.save(print);
    expect(await store.load()).toEqual(print);
  });

  it('passes AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY on every get, set and delete', async () => {
    const { store, optionsSeen } = fixture();
    await store.save(print);
    await store.load();
    await store.clear();
    expect(optionsSeen.length).toBeGreaterThanOrEqual(3);
    expect(optionsSeen.every((o) => o?.keychainAccessible === AFTER_FIRST_UNLOCK)).toBe(true);
  });

  it('clear removes it and load is null after', async () => {
    const { store, items } = fixture();
    await store.save(print);
    await store.clear();
    expect(items.has(VOICE_PRINT_KEY)).toBe(false);
    expect(await store.load()).toBeNull();
  });

  it('a corrupt value loads as null and is deleted', async () => {
    for (const item of ['not json', JSON.stringify({ version: 'v' }), '{"print":"*"}']) {
      const { store, items } = fixture({ item, marker: true });
      expect(await store.load()).toBeNull();
      expect(items.has(VOICE_PRINT_KEY)).toBe(false);
    }
  });

  it('a locked keychain loads as null and deletes nothing', async () => {
    const { store, items, log, lock } = fixture();
    await store.save(print);
    lock(true);
    expect(await store.load()).toBeNull();
    expect(log.filter((e) => e === 'item:delete')).toEqual([]);
    expect(items.has(VOICE_PRINT_KEY)).toBe(true);
    lock(false);
    expect(await store.load()).toEqual(print);
  });

  it('keeps the stored JSON under 2048 bytes', async () => {
    const { store, items } = fixture();
    await store.save(print);
    expect(new TextEncoder().encode(items.get(VOICE_PRINT_KEY)).length).toBeLessThan(2048);
  });

  it('deletes a print with no marker on the first load of a launch', async () => {
    const seeded = fixture();
    await seeded.store.save(print);
    const item = seeded.items.get(VOICE_PRINT_KEY);
    const { store, items } = fixture({ item, marker: false });
    expect(await store.load()).toBeNull();
    expect(items.has(VOICE_PRINT_KEY)).toBe(false);
  });

  it('writes the marker after the item and removes it after the item', async () => {
    const { store, log } = fixture();
    await store.save(print);
    await store.clear();
    expect(log).toEqual(['item:set', 'marker:write', 'item:delete', 'marker:remove']);
  });

  it('checks the marker only on the first load of a launch', async () => {
    const seeded = fixture();
    await seeded.store.save(print);
    const { store, log } = fixture({ item: seeded.items.get(VOICE_PRINT_KEY), marker: true });
    expect(await store.load()).toEqual(print);
    expect(await store.load()).toEqual(print);
    expect(log.filter((e) => e === 'marker:exists')).toHaveLength(1);
  });
});
