import type { SessionStore } from '../core/session/SessionStore';
import type { SetupStore } from '../core/setup/types';
import { createFileSetupStatePort } from '../setup/fileSetupStatePort';
import { createStoredSetupStore } from '../setup/storedSetupStore';

export function createSetup(session: SessionStore): SetupStore {
  return createStoredSetupStore(createFileSetupStatePort(), () => session.get() !== null);
}
