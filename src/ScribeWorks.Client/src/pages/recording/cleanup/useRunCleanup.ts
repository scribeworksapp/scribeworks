import { useState } from 'react';
import { ApiError } from '../../../api/client';
import { cleanupApi } from '../../../api/cleanup';
import type { CleanupRequest } from '../../../api/cleanupTypes';
import { useToast } from '../../../components/Toast';

// Starts a clean-up run (C-CL4). The page shows the running state through the live event, so a success needs
// nothing here; a failure (409 no AI model, 5xx) goes to a toast and leaves the caller usable.
export function useRunCleanup(recordingId: string) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  async function run(request?: CleanupRequest): Promise<boolean> {
    setBusy(true);
    try {
      await cleanupApi.run(recordingId, request);
      return true;
    } catch (error) {
      toast.show({
        message: error instanceof ApiError ? error.message : 'Clean-up could not start. Try again.',
      });
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { run, busy };
}
