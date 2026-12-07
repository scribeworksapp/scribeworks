import type { Diarizer, WindowResult } from './Diarizer';

export interface FakeDiarizerOptions {
  /** 1-based calls of diarizeWindow that throw, counted over the fake's life. */
  failOnTries?: number[];
  available?: boolean;
}

export interface FakeDiarizer extends Diarizer {
  /** How many times diarizeWindow was called. */
  readonly calls: number;
  /** The window indexes it was called with, in order. */
  readonly called: number[];
}

export function abortError(): Error {
  const error = new Error('Aborted');
  error.name = 'AbortError';
  return error;
}

/** Returns the scripted result for the window's index. */
export function createFakeDiarizer(
  results: WindowResult[],
  options: FakeDiarizerOptions = {},
): FakeDiarizer {
  const called: number[] = [];
  return {
    get calls() {
      return called.length;
    },
    called,
    available: async () => options.available ?? true,
    diarizeWindow: async (window, _options, onProgress, signal) => {
      called.push(window.index);
      if (signal.aborted) throw abortError();
      if (options.failOnTries?.includes(called.length))
        throw new Error(`Fake diarizer failed on try ${called.length}`);
      const result = results.find((r) => r.index === window.index);
      if (!result) throw new Error(`No scripted result for window ${window.index}`);
      onProgress(1);
      return structuredClone(result);
    },
  };
}
