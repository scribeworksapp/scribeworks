import type { Diarizer, WindowAudio, WindowResult } from './Diarizer';

const emptyChunks: AsyncIterable<never> = {
  [Symbol.asyncIterator]: () => ({ next: async () => ({ done: true, value: undefined }) }),
};

const window = (index: number): WindowAudio => ({
  index,
  startMs: 600_000 * index,
  endMs: 600_000 * (index + 1),
  chunks: emptyChunks,
});

/** The scripted results the contract asks `make` for: window 1 has a speaker with a null centroid. */
export const contractResults: WindowResult[] = [0, 1].map((index) => ({
  index,
  startMs: 600_000 * index,
  endMs: 600_000 * (index + 1),
  turns: [
    { startMs: 600_000 * index + 1000, endMs: 600_000 * index + 9000, local: 0 },
    { startMs: 600_000 * index + 9000, endMs: 600_000 * index + 9500, local: 1 },
  ],
  speakers: [
    { local: 0, centroid: [0.6, 0.8], speechMs: 8000 },
    { local: 1, centroid: index === 1 ? null : [1, 0], speechMs: 500 },
  ],
}));

const options = { models: { id: 'speakers', files: {} }, threshold: 0.5, threads: 1 };

/**
 * Framework-neutral: returns the failure messages, so Vitest (the fake) and Jest (the native adapter) both assert
 * `toEqual([])`. `make` returns a diarizer that answers each window index with `contractResults`.
 */
export async function diarizerContract(
  make: (results: WindowResult[]) => Diarizer,
): Promise<string[]> {
  const failures: string[] = [];
  const check = (ok: boolean, message: string) => {
    if (!ok) failures.push(message);
  };
  const diarizer = make(contractResults);
  check(await diarizer.available(), 'the diarizer is available');

  const progress: number[] = [];
  const result = await diarizer.diarizeWindow(
    window(1),
    options,
    (f) => progress.push(f),
    new AbortController().signal,
  );
  check(result.index === 1, 'the result carries the window index');
  check(
    result.startMs === 600_000 &&
      result.endMs === 1_200_000 &&
      result.turns.every((t) => t.startMs >= result.startMs && t.endMs <= result.endMs) &&
      result.turns[0]?.startMs === 601_000,
    'turn times are absolute ms in the recording',
  );
  check(
    result.speakers.find((s) => s.local === 1)?.centroid === null,
    'a speaker with no usable turn has a null centroid',
  );
  check(
    JSON.stringify(result.speakers.find((s) => s.local === 0)?.centroid) === '[0.6,0.8]',
    'a speaker with a usable turn keeps its centroid',
  );
  check(progress.length === 0 || progress.every((f) => f >= 0 && f <= 1), 'progress is 0..1');

  const controller = new AbortController();
  controller.abort();
  try {
    await diarizer.diarizeWindow(window(0), options, () => undefined, controller.signal);
    failures.push('an aborted signal rejects');
  } catch (error) {
    check((error as Error).name === 'AbortError', 'an aborted signal rejects with an AbortError');
  }
  return failures;
}
