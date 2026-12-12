import { createSetupStore, emptySetupState } from '../core/setup/setupStore';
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
  return createSetupStore({
    initial: emptySetupState,
    async open() {
      const saved = await port.load();
      if (saved) return saved;
      const first = { ...emptySetupState, seen: hasSession() };
      await port.save(first);
      return first;
    },
    persist: (state) => port.save(state),
  });
}
