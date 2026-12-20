import { useCallback, useEffect, useRef, useState } from 'react';
import type { SharedConsentRequest, VoiceProfilePage } from '../../core/voice/types';
import { useServices } from '../../services/ServicesProvider';

export interface UseVoiceProfile {
  page: VoiceProfilePage | null;
  state: 'loading' | 'loaded' | 'error';
  // The last failure's words, or null.
  error: string | null;
  reload(): Promise<void>;
  // Deletes the profile, then syncs so this phone drops its copy. A failure shows as the screen's error line.
  remove(removeNames?: boolean): Promise<void>;
  // The three that a sheet asks for. Each shows the new page on success and rejects on failure, leaving the screen as
  // it was, so the sheet can show the failure.
  signShared(request: SharedConsentRequest): Promise<void>;
  ownOnly(removeNames: boolean): Promise<void>;
  removeOrThrow(removeNames: boolean): Promise<void>;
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

  const remove = useCallback(
    async (removeNames = false) => {
      if (await run(() => voiceProfile.remove(removeNames))) await syncVoicePrint();
    },
    [run, voiceProfile, syncVoicePrint],
  );

  const adopt = useCallback(async (call: () => Promise<VoiceProfilePage>) => {
    const next = await call();
    if (!mounted.current) return;
    setPage(next);
    setState('loaded');
    setError(null);
  }, []);

  const signShared = useCallback(
    (request: SharedConsentRequest) => adopt(() => voiceProfile.signShared(request)),
    [adopt, voiceProfile],
  );
  const ownOnly = useCallback(
    (removeNames: boolean) => adopt(() => voiceProfile.ownOnly(removeNames)),
    [adopt, voiceProfile],
  );
  const removeOrThrow = useCallback(
    async (removeNames: boolean) => {
      await adopt(() => voiceProfile.remove(removeNames));
      await syncVoicePrint();
    },
    [adopt, voiceProfile, syncVoicePrint],
  );

  useEffect(() => {
    void reload();
  }, [reload]);

  return { page, state, error, reload, remove, signShared, ownOnly, removeOrThrow };
}
