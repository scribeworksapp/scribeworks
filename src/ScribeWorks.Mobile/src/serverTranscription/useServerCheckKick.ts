import { useEffect } from 'react';
import { AppState } from 'react-native';
import { serverAccepts, type Pipeline } from '../core/pipeline/Pipeline';
import type { RecordingsRepo } from '../core/recordings/RecordingsRepo';
import { WORKING_RECHECK_MS } from './serverStage';

// While the app is in the foreground and a row waits on the server, looks on a steady beat for a row whose checkAfter has
// passed and kicks the pipeline for it. The stage itself holds no timer. Only a due row kicks, because a kick also tries
// every row that waits for something else.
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

    const kickWhenDue = () =>
      void repo
        .list()
        .then((rows) => {
          if (!closed && rows.some((r) => serverAccepts(r, Date.now()))) pipeline.kick();
        })
        .catch(() => undefined);

    const sync = () => {
      const wanted = foreground && waiting && !closed;
      if (wanted && !beat) beat = setInterval(kickWhenDue, intervalMs);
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
