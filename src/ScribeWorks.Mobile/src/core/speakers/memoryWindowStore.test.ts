import { describe, expect, it } from 'vitest';
import { createMemoryWindowStore } from './memoryWindowStore';
import { windowStoreContract } from './windowStore.contract';

describe('memory window store', () => {
  it('passes the window store contract', async () => {
    expect(await windowStoreContract(createMemoryWindowStore)).toEqual([]);
  });
});
