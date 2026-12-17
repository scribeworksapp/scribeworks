import { describe, expect, it } from 'vitest';
import { golden } from '../../upload/goldenShape';
import type { Me } from '../upload/RecordingsApi';
import { readMe } from './readMe';

const me = golden('identity/me.json') as Me;

describe('readMe', () => {
  it('reads a known state as itself and keeps isAdmin', () => {
    expect(readMe({ ...me, state: 'pending', isAdmin: true })).toMatchObject({
      state: 'pending',
      isAdmin: true,
    });
  });

  it('an unknown state is never an admin', () => {
    expect(readMe({ ...me, state: 'suspended' as never, isAdmin: true })).toMatchObject({
      state: 'unknown',
      isAdmin: false,
    });
  });

  it('a rejected account is read as itself and is never an admin', () => {
    expect(readMe({ ...me, state: 'rejected', isAdmin: true })).toMatchObject({
      state: 'rejected',
      isAdmin: false,
    });
  });
});
