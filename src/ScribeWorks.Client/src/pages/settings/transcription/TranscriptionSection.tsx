import { useEffect, useState } from 'react';
import { transcriptionApi } from '../../../api/transcription';
import type { TranscriptionAdminView } from '../../../api/transcriptionTypes';
import { useLiveEvent, useReReadOnLive } from '../../../realtime/hooks';
import { CloudModelsCard } from './CloudModelsCard';
import { LocalModelsCard } from './LocalModelsCard';

const LOAD_FAILED = "Couldn't load this. Try again.";

// Settings > Transcription (admins only): the shell. It reads the whole page view once, again on every
// transcriptionChanged and when the live connection returns, and hands it to the two cards. A card that writes gives
// the view the server answered back through onUpdated, so the shell is the only place that holds it.
export function TranscriptionSection() {
  const [view, setView] = useState<TranscriptionAdminView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reRead, setReRead] = useState(0);
  const reReadNow = () => setReRead((n) => n + 1);

  useLiveEvent((e) => {
    if (e.type === 'transcriptionChanged') reReadNow();
  });
  useReReadOnLive(reReadNow);

  useEffect(() => {
    let live = true;
    transcriptionApi.get().then(
      (loaded) => {
        if (!live) return;
        setView(loaded);
        setError(null);
      },
      (e: unknown) => {
        if (live) setError(e instanceof Error ? e.message : LOAD_FAILED);
      },
    );
    return () => {
      live = false;
    };
  }, [reRead]);

  return (
    <section aria-labelledby="transcription-title" className="grid gap-4">
      <h2 id="transcription-title" className="text-lg font-bold text-ink">
        Transcription
      </h2>
      {error && view === null && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
      {view && (
        <>
          <LocalModelsCard view={view} onUpdated={setView} />
          <CloudModelsCard view={view} onUpdated={setView} />
        </>
      )}
    </section>
  );
}
