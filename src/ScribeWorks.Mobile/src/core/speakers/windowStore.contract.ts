import type { WindowResult } from './Diarizer';
import type { SpeakerWindowStore } from './SpeakerWindowStore';

const window = (index: number, centroid: number[] | null = [0.6, 0.8]): WindowResult => ({
  index,
  startMs: index * 1000,
  endMs: index * 1000 + 1000,
  turns: [{ startMs: index * 1000, endMs: index * 1000 + 500, local: 0 }],
  speakers: [{ local: 0, centroid, speechMs: 500 }],
});

/** Framework-neutral: returns the failure messages, so Vitest and Jest both assert `toEqual([])`. */
export async function windowStoreContract(make: () => SpeakerWindowStore): Promise<string[]> {
  const failures: string[] = [];
  const check = (ok: boolean, message: string) => {
    if (!ok) failures.push(message);
  };
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

  const empty = make();
  check((await empty.load('none')).length === 0, 'an unknown recording loads no windows');

  const store = make();
  await store.append('a', window(1));
  await store.append('a', window(0, null));
  await store.append('a', window(2));
  check(
    same(
      (await store.load('a')).map((w) => w.index),
      [0, 1, 2],
    ),
    'load returns the windows in index order',
  );
  check(
    same(await store.load('a'), [window(0, null), window(1), window(2)]),
    'load returns what was appended, a null centroid included',
  );

  await store.append('a', window(1, [1, 0]));
  const again = await store.load('a');
  check(
    again.length === 3 && same(again[1], window(1, [1, 0])),
    'appending an index again replaces that window',
  );

  await store.append('b', window(0));
  await store.clear('a');
  check((await store.load('a')).length === 0, 'clear removes the recording windows');
  check((await store.load('b')).length === 1, 'clear leaves other recordings alone');
  await store.clear('a');
  return failures;
}
