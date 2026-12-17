import { useCallback, useEffect, useRef, useState } from 'react';
import { liveConnector } from '../../../live/startLive';
import type { CleanupMode, CleanupView } from '../../../core/cleanup/types';
import { ApiFailure } from '../../../core/upload/RecordingsApi';
import { useServices } from '../../../services/ServicesProvider';

export type CleanupFailure = 'offline' | 'failed';

// The version of the transcript on show.
export type TranscriptVersion = 'clean' | 'raw';

export interface CleanupState {
  view: CleanupView | null;
  loading: boolean;
  // The last read's failure. The screen keeps the raw text and says nothing about it.
  failure: CleanupFailure | null;
  // What the Clean and Raw switch shows: the person's open-in setting until they pick.
  version: TranscriptVersion;
  setVersion: (version: TranscriptVersion) => void;
  // Starts a clean-up (C-CL4); a part index retries one failed part. Resolves to the error to show, or null when the
  // server took it.
  start: (request?: { mode?: CleanupMode; partIndex?: number }) => Promise<string | null>;
  // The error of the last start, until the next one works.
  startError: string | null;
  retry: () => void;
}

function startMessage(error: unknown): string {
  if (error instanceof ApiFailure) {
    if (error.kind === 'offline') return "Can't reach your server. Try again when you're online.";
    if (error.status === 409) return 'No AI model is set up on your server yet.';
  }
  return "Clean-up couldn't be started. Try again.";
}

// C-CL2: the clean-up view of a recording that is on the server. It reads again when the server says the recording
// changed (a clean-up run moves it through queued, running and done) and when the live connection comes back.
export function useCleanup(serverId: string | undefined, focused: boolean): CleanupState {
  const { api, session, live } = useServices();
  const [view, setView] = useState<CleanupView | null>(null);
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<CleanupFailure | null>(null);
  const [picked, setPicked] = useState<TranscriptVersion | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const current = useRef(serverId);
  current.current = serverId;

  // Another recording starts with nothing of this one's.
  useEffect(() => {
    setView(null);
    setFailure(null);
    setPicked(null);
    setStartError(null);
  }, [serverId]);

  useEffect(() => {
    if (!serverId) {
      setLoading(false);
      return;
    }
    if (!focused) return;
    let alive = true;
    const load = async () => {
      try {
        const next = await api.getCleanup(serverId);
        if (!alive) return;
        setView(next);
        setFailure(null);
      } catch (error) {
        if (!alive) return;
        setFailure(error instanceof ApiFailure && error.kind === 'offline' ? 'offline' : 'failed');
      } finally {
        if (alive) setLoading(false);
      }
    };
    setLoading(true);
    void load();

    // The phone's own live connection, only while this recording is on screen.
    let stop: () => void = () => undefined;
    if (session.get()) {
      const connection = liveConnector(session, live)();
      let wentLive = false;
      const offState = connection.onState((state) => {
        if (state !== 'live') return;
        // The first 'live' follows the read above; later ones follow a lost connection.
        if (wentLive) void load();
        wentLive = true;
      });
      const offEvent = connection.onEvent((event) => {
        if (event.type === 'recordingChanged' && event.recordingId === serverId) void load();
      });
      connection.start();
      stop = () => {
        offState();
        offEvent();
        void connection.stop();
      };
    }
    return () => {
      alive = false;
      stop();
    };
  }, [api, session, live, serverId, focused, attempt]);

  const start = useCallback(
    async (request?: { mode?: CleanupMode; partIndex?: number }) => {
      const id = current.current;
      if (!id) return null;
      try {
        const next = await api.startCleanup(id, request);
        if (current.current === id) {
          setView(next);
          setStartError(null);
        }
        return null;
      } catch (error) {
        const message = startMessage(error);
        if (current.current === id) setStartError(message);
        return message;
      }
    },
    [api],
  );

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  // An open-in setting this build doesn't know shows the raw text.
  const opensIn = view?.openIn === 'clean' ? 'clean' : 'raw';
  const version: TranscriptVersion = picked ?? opensIn;
  return { view, loading, failure, version, setVersion: setPicked, start, startError, retry };
}
