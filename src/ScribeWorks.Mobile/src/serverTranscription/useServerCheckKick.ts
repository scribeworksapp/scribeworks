import { useEffect } from 'react';
import { AppState } from 'react-native';
import type { Pipeline } from '../core/pipeline/Pipeline';
import type { RecordingsRepo } from '../core/recordings/RecordingsRepo';
import { WORKING_RECHECK_MS } from './serverStage';

// While the app is in the foreground and a row waits on the server, kicks the pipeline on a steady beat, so the server
// stage asks again as each row's checkAfter passes. The stage itself holds no timer. A kick that finds nothing due does
// nothing.
export function useServerCheckKick(
  repo: RecordingsRepo,
  pipeline: Pipeline,
  intervalMs = WORKING_RECHECK_MS,
): void {
  useEffect(() => {
    let foreground = AppState.currentState !== 'background';
    let waiting = false;
    let beat: ReturnType<typeof setInterval> | null = null;
    let closed = false;

    const sync = () => {
      const wanted = foreground && waiting && !closed;
      if (wanted && !beat) beat = setInterval(() => pipeline.kick(), intervalMs);
      else if (!wanted && beat) {
        clearInterval(beat);
        beat = null;
      }
    };
    const look = () =>
      void repo
        .list()
        .then((rows) => {
          waiting = rows.some((r) => r.stage === 'on_server');
          sync();
        })
        .catch(() => undefined);

    const appState = AppState.addEventListener('change', (state) => {
      foreground = state !== 'background';
      sync();
    });
    const unsubscribe = repo.subscribe(look);
    look();
    return () => {
      closed = true;
      unsubscribe();
      appState.remove();
      sync();
    };
  }, [repo, pipeline, intervalMs]);
}
