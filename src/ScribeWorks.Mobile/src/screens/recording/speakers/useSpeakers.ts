import { useCallback, useEffect, useRef, useState } from 'react';
import type { RecordingSpeakers, SpeakersState } from '../../../core/speakers/SpeakersApi';
import { ApiFailure } from '../../../core/upload/RecordingsApi';
import { useServices } from '../../../services/ServicesProvider';

// How often the view is read again while the server is still looking for speakers.
export const speakersReloadMs = 3000;

export interface UseSpeakers {
  // 'none' when the recording isn't on the server or the server couldn't be reached.
  state: SpeakersState;
  view: RecordingSpeakers | null;
  // Names (or clears, with null) a speaker. A failure rejects with the ApiFailure and the old name stays.
  rename(speakerId: string, name: string | null): Promise<void>;
  reload(): Promise<void>;
}

// The server's view of a recording's speakers. `refreshOn` is anything that should make it read again when it changes
// (the screen passes whether the audio has been uploaded).
export function useSpeakers(serverId: string | undefined, refreshOn?: unknown): UseSpeakers {
  const { speakers } = useServices();
  const [view, setView] = useState<RecordingSpeakers | null>(null);
  const live = useRef(true);
  const current = useRef(serverId);
  current.current = serverId;

  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  const reload = useCallback(async () => {
    if (!serverId) return;
    try {
      const next = await speakers.get(serverId);
      if (live.current && current.current === serverId) setView(next);
    } catch (error) {
      // Offline or refused: the screen stays as it was (the v1 screen if nothing was ever read).
      if (!(error instanceof ApiFailure)) throw error;
    }
  }, [speakers, serverId]);

  // Another recording starts blank; the same one keeps its view until the reload returns.
  useEffect(() => {
    setView(null);
  }, [serverId]);

  useEffect(() => {
    void reload();
  }, [reload, refreshOn]);

  const state = view?.speakers.state ?? 'none';
  const searching = state === 'queued' || state === 'running';
  useEffect(() => {
    if (!searching) return;
    const timer = setInterval(() => void reload(), speakersReloadMs);
    return () => clearInterval(timer);
  }, [searching, reload]);

  const rename = useCallback(
    async (speakerId: string, name: string | null) => {
      if (!serverId) return;
      const next = await speakers.name(serverId, speakerId, name);
      if (live.current && current.current === serverId) setView(next);
    },
    [speakers, serverId],
  );

  return { state, view, rename, reload };
}
