import type { Diarizer } from '../speakers/Diarizer';
import type { Transcriber } from '../transcribe/Transcriber';

export type TurnHolder = 'live' | 'pipeline';

// One engine job at a time: the speaker finder and a speech model together ran 3 to 7 times slower.
export interface EngineTurn {
  // Runs `work` once it has the turn. When the turn is free, a waiting 'live' job goes before a waiting 'pipeline' job.
  // A signal that aborts while the job waits takes it out of the queue and rejects with an AbortError; once the work
  // has started, the signal is the work's own business.
  run<T>(who: TurnHolder, signal: AbortSignal | null, work: () => Promise<T>): Promise<T>;
}

interface Waiting {
  who: TurnHolder;
  start(): void;
}

function abortError(): Error {
  const error = new Error('Aborted');
  error.name = 'AbortError';
  return error;
}

export function createEngineTurn(): EngineTurn {
  let busy = false;
  const queue: Waiting[] = [];

  const next = () => {
    const at = queue.findIndex((waiting) => waiting.who === 'live');
    const [waiting] = queue.splice(at < 0 ? 0 : at, 1);
    if (waiting) waiting.start();
    else busy = false;
  };

  const execute = async <T>(work: () => Promise<T>): Promise<T> => {
    try {
      return await work();
    } finally {
      next();
    }
  };

  return {
    run<T>(who: TurnHolder, signal: AbortSignal | null, work: () => Promise<T>): Promise<T> {
      if (signal?.aborted) return Promise.reject(abortError());
      if (!busy) {
        busy = true;
        return execute(work);
      }
      return new Promise<T>((resolve, reject) => {
        const onAbort = () => {
          const at = queue.indexOf(waiting);
          if (at >= 0) queue.splice(at, 1);
          reject(abortError());
        };
        const waiting: Waiting = {
          who,
          start: () => {
            signal?.removeEventListener('abort', onAbort);
            execute(work).then(resolve, reject);
          },
        };
        signal?.addEventListener('abort', onAbort, { once: true });
        queue.push(waiting);
      });
    },
  };
}

// Each speaker window holds the turn for itself only, so a live job can go between two windows.
export function turnedDiarizer(diarizer: Diarizer, turn: EngineTurn, who: TurnHolder): Diarizer {
  return {
    available: () => diarizer.available(),
    diarizeWindow: (window, options, onProgress, signal) =>
      turn.run(who, signal, () => diarizer.diarizeWindow(window, options, onProgress, signal)),
  };
}

// A transcription run holds the turn from the engine loading to the engine being released.
export function turnedTranscriber(
  transcriber: Transcriber,
  turn: EngineTurn,
  who: TurnHolder,
): Transcriber {
  return {
    transcribe: (rec, options) =>
      turn.run(who, options.signal, () => transcriber.transcribe(rec, options)),
  };
}
