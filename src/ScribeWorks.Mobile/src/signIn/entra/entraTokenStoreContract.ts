import type { EntraTokenStore } from './EntraTokenStore';

/** Framework-neutral: returns failure messages; assert `toEqual([])` in Vitest or Jest. */
export async function entraTokenStoreContract<T>(
  make: (backing: T) => EntraTokenStore,
  createBacking: () => T,
): Promise<string[]> {
  const failures: string[] = [];
  const check = (ok: boolean, message: string) => {
    if (!ok) failures.push(message);
  };

  const store = make(createBacking());
  check(store.getRefreshToken() === null, 'starts with no refresh token');
  check(store.getAccess() === null, 'starts with no access token');

  await Promise.resolve(store.setRefreshToken('refresh-1'));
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

  const backing = createBacking();
  await Promise.resolve(make(backing).setRefreshToken('persisted'));
  check(
    make(backing).getRefreshToken() === 'persisted',
    'refresh token survives recreating the store over the same backing storage',
  );

  return failures;
}
