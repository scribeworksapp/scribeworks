import type { PlaudKeys } from '../../core/plaud/PlaudKeys';
import {
  createPlaudAccountClient,
  type PlaudAccountClient,
  type PlaudCredentials,
} from './plaudAccountClient';
import type { PlaudKeyStore } from './plaudKeyStore';

export { PlaudBadLoginError, PlaudNetworkError, PlaudSerialNotOnAccountError } from './plaudErrors';
export type { PlaudCredentials } from './plaudAccountClient';

export interface UnlockDeps {
  client?: PlaudAccountClient;
  // When given, the keys are saved per serial so the device works offline afterwards.
  store?: PlaudKeyStore;
}

// One-time unlock: signs in with the owner's own Plaud login and returns the keys protocol 20 needs. The password is
// used for this call only and is never stored or logged.
export async function unlockDevice(
  serial: string,
  credentials: PlaudCredentials,
  { client = createPlaudAccountClient(), store }: UnlockDeps = {},
): Promise<PlaudKeys> {
  const material = await client.fetchUnlockMaterial(serial, credentials);
  const keys: PlaudKeys = { serial, ...material };
  await store?.set(keys);
  return keys;
}
