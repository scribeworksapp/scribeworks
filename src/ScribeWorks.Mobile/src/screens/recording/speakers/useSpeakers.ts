import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PendingName } from '../../../core/speakers/PendingNames';
import type { RecordingSpeakers, SpeakersState } from '../../../core/speakers/SpeakersApi';
import { ApiFailure } from '../../../core/upload/RecordingsApi';
import { useServices } from '../../../services/ServicesProvider';

// How often the view is read again while the server is still looking for speakers.
export const speakersReloadMs = 3000;

export interface UseSpeakers {
  // 'none' when the recording isn't on the server or the server couldn't be reached.
  state: SpeakersState;
  view: RecordingSpeakers | null;
  // Names (or clears, with null) a speaker. Any failure but offline rejects with the ApiFailure and the old name stays.
  // While the server can't be reached the name waits on the phone and shows at once; the promise still resolves.
  rename(speakerId: string, name: string | null): Promise<void>;
  // The last read's failure when it was not just "can't reach the server" (signed out, refused, a server error);
  // null after a good read. Offline stays silent: the screen keeps what it had.
  failure: ApiFailure | null;
  reload(): Promise<void>;
}

// The server's view of a recording's speakers. `refreshOn` is anything that should make it read again when it changes
// (the screen passes whether the audio has been uploaded).
export function useSpeakers(serverId: string | undefined, refreshOn?: unknown): UseSpeakers {
  const { speakers, pendingNames } = useServices();
  const [loaded, setView] = useState<RecordingSpeakers | null>(null);
  const [failure, setFailure] = useState<ApiFailure | null>(null);
  const [waiting, setWaiting] = useState<PendingName[]>([]);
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
      if (live.current && current.current === serverId) {
        setView(next);
        setFailure(null);
      }
    } catch (error) {
      if (!(error instanceof ApiFailure)) throw error;
      // Offline: the screen stays as it was (the v1 screen if nothing was ever read). Anything else is surfaced.
      if (error.kind !== 'offline' && live.current && current.current === serverId)
        setFailure(error);
    }
  }, [speakers, serverId]);

  // Another recording starts blank; the same one keeps its view until the reload returns.
  useEffect(() => {
    setView(null);
  }, [serverId]);

  useEffect(() => {
    void reload();
  }, [reload, refreshOn]);

  // Names waiting to be sent show as if the server had taken them.
  const view = useMemo(() => {
    const mine = waiting.filter((w) => w.serverId === serverId);
    return loaded && mine.length > 0 ? withNames(loaded, mine) : loaded;
  }, [loaded, waiting, serverId]);

  const waitingCount = useRef(0);
  useEffect(() => {
    const read = () =>
      void pendingNames.list().then((items) => {
        if (!live.current) return;
        // A name that left the queue was sent: read the view again so it shows the server's answer.
        if (items.length < waitingCount.current) void reload();
        waitingCount.current = items.length;
        setWaiting(items);
      });
    read();
    return pendingNames.subscribe(read);
  }, [pendingNames, reload]);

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
      try {
        const next = await speakers.name(serverId, speakerId, name);
        if (live.current && current.current === serverId) setView(next);
        // The server has the new name, so a name waiting for this speaker is out of date and must not be sent later.
        // The rename is done; a failure to tidy the queue must not undo it.
        await pendingNames.remove({ serverId, speakerId }).catch(() => undefined);
      } catch (error) {
        // Only "can't reach the server" waits; anything else is the screen's to show.
        // A cleared name can't wait: a waiting name is always text.
        if (!(error instanceof ApiFailure) || error.kind !== 'offline' || name === null)
          throw error;
        await pendingNames.add({ serverId, speakerId, name });
      }
    },
    [speakers, pendingNames, serverId],
  );

  return { state, view, failure, rename, reload };
}

function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');
}

function withNames(view: RecordingSpeakers, waiting: PendingName[]): RecordingSpeakers {
  return {
    ...view,
    speakers: {
      ...view.speakers,
      rows: view.speakers.rows.map((row) => {
        const item = waiting.find((w) => w.speakerId === row.id);
        if (!item) return row;
        return { ...row, name: item.name, label: item.name, initials: initialsOf(item.name) };
      }),
    },
  };
}
