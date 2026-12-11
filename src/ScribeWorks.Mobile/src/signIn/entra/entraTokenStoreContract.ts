import type { EntraTokenStore } from './EntraTokenStore';
import type { FakeEntraTokenStoreBacking } from './fakeEntraTokenStore';

/** Framework-neutral: returns failure messages; assert `toEqual([])` in Vitest or Jest. */
export async function entraTokenStoreContract(
  make: (backing?: FakeEntraTokenStoreBacking) => EntraTokenStore,
): Promise<string[]> {
  const failures: string[] = [];
  const check = (ok: boolean, message: string) => {
    if (!ok) failures.push(message);
  };

  const store = make();
  check(store.getRefreshToken() === null, 'starts with no refresh token');
  check(store.getAccess() === null, 'starts with no access token');

  store.setRefreshToken('refresh-1');
  store.setAccess({ accessToken: 'access-1', expiresAt: 42 });
  check(store.getRefreshToken() === 'refresh-1', 'refresh token round-trips');
  check(
    JSON.stringify(store.getAccess()) ===
      JSON.stringify({ accessToken: 'access-1', expiresAt: 42 }),
    'access token round-trips',
  );

  await store.clear();
  check(store.getRefreshToken() === null, 'clear removes refresh token');
  check(store.getAccess() === null, 'clear removes access token');

  const backing: FakeEntraTokenStoreBacking = { refreshToken: null, access: null };
  make(backing).setRefreshToken('persisted');
  check(
    make(backing).getRefreshToken() === 'persisted',
    'refresh token survives recreating the store over the same backing storage',
  );

  return failures;
}
