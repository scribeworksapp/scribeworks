import type { CleanupMode, CleanupView } from '../../../core/cleanup/types';

export type CleanupFailure = 'offline' | 'failed';

// The version of the transcript on show.
export type TranscriptVersion = 'clean' | 'raw';

export interface CleanupState {
  view: CleanupView | null;
  loading: boolean;
  failure: CleanupFailure | null;
  // What the Clean and Raw switch shows: the person's open-in setting until they pick.
  version: TranscriptVersion;
  setVersion: (version: TranscriptVersion) => void;
  // Starts a clean-up (C-CL4); a part index retries one failed part.
  start: (request?: { mode?: CleanupMode; partIndex?: number }) => Promise<void>;
  retry: () => void;
}

// C-CL2: the clean-up view of a recording that is on the server, polled while a run is going.
// TODO: loading, polling and start through api.getCleanup and api.startCleanup replace this inert result.
export function useCleanup(serverId: string | undefined, focused: boolean): CleanupState {
  void serverId;
  void focused;
  return {
    view: null,
    loading: false,
    failure: null,
    version: 'raw',
    setVersion: () => undefined,
    start: async () => undefined,
    retry: () => undefined,
  };
}
