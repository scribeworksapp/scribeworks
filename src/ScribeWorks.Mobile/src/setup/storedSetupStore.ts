import { createSetupStore, emptySetupState, migrateSetupState } from '../core/setup/setupStore';
import type { SetupState, SetupStore } from '../core/setup/types';

export interface SetupStatePort {
  // null when nothing was saved yet.
  load(): Promise<SetupState | null>;
  save(state: SetupState): Promise<void>;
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
      if (saved) return migrateSetupState(saved);
      const first = { ...emptySetupState, seen: signedInAtStart };
      await port.save(first);
      return first;
    },
    persist: (state) => port.save(state),
  });
}
