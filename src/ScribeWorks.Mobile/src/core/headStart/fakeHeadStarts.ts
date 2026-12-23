import type { HeadStart, HeadStarts } from './HeadStart';

export interface FakeHeadStarts extends HeadStarts {
  // What finish() gives for each recording; absent = null.
  records: Map<string, HeadStart>;
  finishes: string[];
  clears: string[];
  // Makes finish() wait until the returned function is called.
  holdFinish(): () => void;
}

export function createFakeHeadStarts(records: Record<string, HeadStart> = {}): FakeHeadStarts {
  const held: Promise<void>[] = [];
  const fake: FakeHeadStarts = {
    records: new Map(Object.entries(records)),
    finishes: [],
    clears: [],
    holdFinish() {
      let release: () => void = () => undefined;
      held.push(new Promise<void>((resolve) => (release = resolve)));
      return release;
    },
    async finish(recordingId, signal) {
      fake.finishes.push(recordingId);
      const gate = held.shift();
      if (gate) {
        await new Promise<void>((resolve, reject) => {
          const abort = () => reject(new DOMException('Aborted', 'AbortError'));
          if (signal.aborted) return abort();
          signal.addEventListener('abort', abort, { once: true });
          void gate.then(() => {
            signal.removeEventListener('abort', abort);
            resolve();
          });
        });
      }
      return fake.records.get(recordingId) ?? null;
    },
    async clear(recordingId) {
      fake.clears.push(recordingId);
      fake.records.delete(recordingId);
    },
  };
  return fake;
}
