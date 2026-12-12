import { withChange, type LanguageSpan } from '../languages/spans';
import type { LocalRecording } from '../recordings/types';
import type { RecorderStatus } from '../../../modules/lock-card';
import type { MicSource } from './MicSource';

type Method = keyof MicSource;

export interface FakeMicSource extends MicSource {
  // Sets the status and notifies subscribers.
  setStatus(status: RecorderStatus): void;
  // The next call to this method rejects (or throws, for the synchronous ones) with the error, once.
  failNext(method: Method, error: Error): void;
  // Method names in call order.
  calls: Method[];
  // What setTitle got.
  titles: string[];
  // What languages() gives when idle, and what a start copies. Set it to change the defaults.
  defaultSpans: readonly LanguageSpan[];
}

const idle: RecorderStatus = {
  phase: 'idle',
  id: null,
  elapsedMs: 0,
  meteringDb: null,
  bookmarkCount: 0,
};

const recordingRow = (): LocalRecording => ({
  id: 'fake-mic-1',
  sourceKind: 'mic',
  sourceName: 'Phone mic',
  externalId: 'fake-mic-stop-1',
  title: 'Recording',
  recordedAt: '2026-12-06T10:00:00+07:00',
  durationMs: 1000,
  audioUri: 'file:///documents/recordings/fake-mic-stop-1.m4a',
  mimeType: 'audio/mp4',
  stage: 'queued',
  progress: 0,
  audioUploaded: false,
  sendToWebhooks: true,
  createdAt: '2026-12-06T10:00:00Z',
});

export function createFakeMicSource(): FakeMicSource {
  let status: RecorderStatus = { ...idle };
  const listeners = new Set<(status: RecorderStatus) => void>();
  const failures = new Map<Method, Error>();
  // The spans of the recording in progress; null when idle.
  let current: readonly LanguageSpan[] | null = null;
  const copy = (spans: readonly LanguageSpan[]): LanguageSpan[] =>
    spans.map((span) => ({ fromMs: span.fromMs, codes: [...span.codes] }));
  const same = (a: readonly LanguageSpan[], b: readonly LanguageSpan[]): boolean =>
    JSON.stringify(a) === JSON.stringify(b);
  const fake: FakeMicSource = {
    calls: [],
    titles: [],
    defaultSpans: [{ fromMs: 0, codes: ['en'] }],
    setStatus(next) {
      status = next;
      listeners.forEach((listener) => listener(next));
    },
    failNext(method, error) {
      failures.set(method, error);
    },
    start: () =>
      run('start', async () => {
        current = copy(fake.defaultSpans);
      }),
    pause: () => run('pause', async () => undefined),
    resume: () => run('resume', async () => undefined),
    bookmark: () => run('bookmark', async () => undefined),
    stop: () =>
      run('stop', async () => {
        const row = { ...recordingRow(), languages: copy(current ?? fake.defaultSpans) };
        current = null;
        return row;
      }),
    discard: () =>
      run('discard', async () => {
        current = null;
      }),
    drain: () => run('drain', async () => undefined),
    setTitle(title) {
      fake.calls.push('setTitle');
      fake.titles.push(title);
    },
    languages() {
      fake.calls.push('languages');
      return current ?? fake.defaultSpans;
    },
    setLanguages(codes) {
      fake.calls.push('setLanguages');
      if (!current) return;
      const next = withChange(current, status.elapsedMs, codes);
      if (same(current, next)) return;
      current = next;
      listeners.forEach((listener) => listener(status));
    },
    status() {
      fake.calls.push('status');
      return status;
    },
    subscribe(listener) {
      fake.calls.push('subscribe');
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };

  function run<T>(method: Method, work: () => Promise<T>): Promise<T> {
    fake.calls.push(method);
    const error = failures.get(method);
    if (error) {
      failures.delete(method);
      return Promise.reject(error);
    }
    return work();
  }
  return fake;
}
