import { createSetupStore, emptySetupState, migrateSetupState } from '../core/setup/setupStore';
import type { SetupState, SetupStore } from '../core/setup/types';

// What is written beside the state. A file saved before the Languages and Speech model split has no marker (D23).
export const storedVersion = 2;
export type StoredSetupState = SetupState & { version?: number };

export interface SetupStatePort {
  // null when nothing was saved yet.
  load(): Promise<StoredSetupState | null>;
  save(state: StoredSetupState): Promise<void>;
}

// Setup state kept on the phone. With no saved file on the first load, a phone that already holds a session is an
// existing install and is marked seen, so it gets no wizard (D10, D24); otherwise the wizard opens after sign-in.
export function createStoredSetupStore(
  port: SetupStatePort,
  hasSession: () => boolean,
): SetupStore {
  // Read at launch, before the file is read: the session may change while the load is in flight.
  const signedInAtStart = hasSession();
  return createSetupStore({
    // Until the file has loaded nobody is sent to the wizard: the answer is not known yet.
    initial: { ...emptySetupState, seen: true },
    async open() {
      const saved = await port.load();
      if (saved) {
        // Only a state with no marker is old; a new one that has Languages done and no Speech model outcome is real.
        const { version, ...state } = saved;
        return version === undefined ? migrateSetupState(state) : state;
      }
      const first = { ...emptySetupState, seen: signedInAtStart };
      await port.save({ ...first, version: storedVersion });
      return first;
    },
    persist: (state) => port.save({ ...state, version: storedVersion }),
  });
}
