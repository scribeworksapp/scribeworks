import { describe, expect, it } from 'vitest';
import { headStartStoreContract } from './headStartStore.contract';
import { createMemoryHeadStartStore } from './memoryHeadStartStore';

describe('memory head start store', () => {
  it('passes the head start store contract', async () => {
    expect(await headStartStoreContract(createMemoryHeadStartStore)).toEqual([]);
  });
});
