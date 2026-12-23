import type { HostEnv } from '../../lockedSync/host';

// C6: When the head start may run. Keeps native's switch right (setLiveCopyEnabled) too.
export interface HeadStartRules {
  start(env: HostEnv): () => void;
  // Reads the battery again, because its events don't reach an app in the background.
  refresh(): Promise<void>;
  mayRun(): boolean;
}

// iPhone never: only the app state 'active' counts as open there, because 'inactive' comes just before a lock.
export const LIVE_IN_BACKGROUND = { android: true, ios: false } as const;
