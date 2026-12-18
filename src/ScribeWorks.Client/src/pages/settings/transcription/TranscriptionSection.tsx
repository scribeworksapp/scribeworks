import { useEffect, useRef, useState } from 'react';
import { transcriptionApi } from '../../../api/transcription';
import type { TranscriptionAdminView } from '../../../api/transcriptionTypes';
import { useLiveEvent, useReReadOnLive } from '../../../realtime/hooks';
import { CloudModelsCard } from './CloudModelsCard';
import { LocalModelsCard } from './LocalModelsCard';
import { ServerSwitch } from './ServerSwitch';
import { StatsLine } from './StatsLine';

const LOAD_FAILED = "Couldn't load this. Try again.";

// Settings > Transcription (admins only): the shell. It reads the whole page view once, again on every
// transcriptionChanged and when the live connection returns, and hands it to the two cards. A card that writes gives
// the view the server answered back through onUpdated, so the shell is the only place that holds it.
export function TranscriptionSection() {
  const [view, setView] = useState<TranscriptionAdminView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reRead, setReRead] = useState(0);
  // Counts reads and writes, so a slow read never replaces the answer of a write or read that came after it.
  const latest = useRef(0);
  const reReadNow = () => setReRead((n) => n + 1);

  useLiveEvent((e) => {
    if (e.type === 'transcriptionChanged') reReadNow();
  });
  useReReadOnLive(reReadNow);

  useEffect(() => {
    const mine = ++latest.current;
    transcriptionApi.get().then(
      (loaded) => {
        if (mine !== latest.current) return;
        setView(loaded);
        setError(null);
      },
      (e: unknown) => {
        if (mine === latest.current) setError(e instanceof Error ? e.message : LOAD_FAILED);
      },
    );
  }, [reRead]);

  const onUpdated = (written: TranscriptionAdminView) => {
    latest.current++;
    setView(written);
    setError(null);
  };

  return (
    <section aria-labelledby="transcription-title" className="grid gap-4">
      <h2 id="transcription-title" className="text-lg font-bold text-ink">
        Transcription
      </h2>
      <p className="-mt-3 text-ink-muted">
        Let people send their audio here to be transcribed with bigger models than a phone can run.
      </p>
      {error && view === null && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
      {view && (
        <>
          <div className="grid gap-4" data-testid="transcription-local-area">
            <ServerSwitch view={view} onUpdated={onUpdated} />
            <StatsLine stats={view.stats} />
            <LocalModelsCard view={view} onUpdated={onUpdated} />
          </div>
          <CloudModelsCard view={view} onUpdated={onUpdated} />
        </>
      )}
    </section>
  );
}
