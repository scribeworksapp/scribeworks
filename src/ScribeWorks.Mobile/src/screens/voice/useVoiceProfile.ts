import { useCallback, useEffect, useRef, useState } from 'react';
import type { VoiceProfilePage } from '../../core/voice/types';
import { useServices } from '../../services/ServicesProvider';

export interface UseVoiceProfile {
  page: VoiceProfilePage | null;
  state: 'loading' | 'loaded' | 'error';
  // The last failure's words, or null.
  error: string | null;
  reload(): Promise<void>;
  // Deletes the profile, then syncs so this phone drops its copy.
  remove(): Promise<void>;
}

// The person's voice profile page. A failed load keeps the last page on screen.
export function useVoiceProfile(): UseVoiceProfile {
  const { voiceProfile, syncVoicePrint } = useServices();
  const [page, setPage] = useState<VoiceProfilePage | null>(null);
  const [state, setState] = useState<UseVoiceProfile['state']>('loading');
  const [error, setError] = useState<string | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const run = useCallback(async (call: () => Promise<VoiceProfilePage>) => {
    try {
      const next = await call();
      if (!mounted.current) return false;
      setPage(next);
      setState('loaded');
      setError(null);
      return true;
    } catch (e) {
      if (!mounted.current) return false;
      setState('error');
      setError(e instanceof Error ? e.message : 'Something went wrong');
      return false;
    }
  }, []);

  const reload = useCallback(async () => {
    await run(() => voiceProfile.page());
  }, [run, voiceProfile]);

  const remove = useCallback(async () => {
    if (await run(() => voiceProfile.remove())) await syncVoicePrint();
  }, [run, voiceProfile, syncVoicePrint]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { page, state, error, reload, remove };
}
