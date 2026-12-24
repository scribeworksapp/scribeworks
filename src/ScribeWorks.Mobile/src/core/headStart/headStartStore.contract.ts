import type { HeadStart, HeadStartStore } from './HeadStart';

const headStart = (id: string, overrides: Partial<HeadStart> = {}): HeadStart => ({
  version: 1,
  recordingId: id,
  cut: 'turns',
  windows: [
    {
      index: 0,
      startMs: 0,
      endMs: 300_000,
      turns: [{ startMs: 0, endMs: 500, local: 0 }],
      speakers: [{ local: 0, centroid: null, speechMs: 500 }],
    },
  ],
  modelId: 'parakeet',
  pieces: [{ startMs: 0, endMs: 500, text: 'Hello', levelDb: null, codes: [] }],
  coveredToMs: 500,
  decodeMs: 40,
  vocabularyHints: false,
  ...overrides,
});

/** Framework-neutral: returns the failure messages, so Vitest and Jest both assert `toEqual([])`. */
export async function headStartStoreContract(make: () => HeadStartStore): Promise<string[]> {
  const failures: string[] = [];
  const check = (ok: boolean, message: string) => {
    if (!ok) failures.push(message);
  };
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

  const empty = make();
  check((await empty.load('none')) === null, 'an unknown recording loads null');
  check((await empty.ids()).length === 0, 'an empty store has no ids');
  await empty.clear('none');

  const store = make();
  const first = headStart('a');
  await store.save(first);
  check(
    same(await store.load('a'), first),
    'load returns what was saved, a null centroid and an empty list included',
  );

  const second = headStart('a', { coveredToMs: 900, pieces: [], windows: [] });
  await store.save(second);
  check(same(await store.load('a'), second), 'save replaces the saved record');

  await store.save(headStart('b'));
  check(same((await store.ids()).sort(), ['a', 'b']), 'ids lists each saved recording once');

  await store.clear('a');
  check((await store.load('a')) === null, 'clear removes the record');
  check(same(await store.load('b'), headStart('b')), 'clear leaves other recordings alone');
  check(same(await store.ids(), ['b']), 'ids no longer lists a cleared recording');
  await store.clear('a');
  return failures;
}
