import { describe, expect, it } from 'vitest';
import { createFakeEntraTokenStore } from './fakeEntraTokenStore';
import { entraTokenStoreContract } from './entraTokenStoreContract';

describe('entraTokenStoreContract', () => {
  it('fakeEntraTokenStore satisfies C-E4 storage behaviour', async () => {
    expect(await entraTokenStoreContract(createFakeEntraTokenStore)).toEqual([]);
  });
});
