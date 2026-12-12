import { describe, expect, it, vi } from 'vitest';
import type { RecorderStatus } from '../../../modules/lock-card';
import { createFakeMicSource } from './fakeMicSource';

const at = (elapsedMs: number): RecorderStatus => ({
  phase: 'recording',
  id: 'fake-mic-1',
  elapsedMs,
  meteringDb: null,
  bookmarkCount: 0,
});

describe('fakeMicSource languages', () => {
  it('gives the settable defaults when idle', () => {
    const mic = createFakeMicSource();
    const spans = [{ fromMs: 0, codes: ['th', 'en'] }];
    mic.defaultSpans = spans;
    expect(mic.languages()).toBe(spans);
  });

  it('records changes after 5 s and after 20 s, and puts them on the row', async () => {
    const mic = createFakeMicSource();
    mic.defaultSpans = [{ fromMs: 0, codes: ['th', 'en'] }];
    await mic.start();
    mic.setStatus(at(5_000));
    mic.setLanguages(['th']);
    // Within 10 s of the first change: replaces it.
    expect(mic.languages()).toEqual([{ fromMs: 0, codes: ['th'] }]);
    mic.setStatus(at(20_000));
    mic.setLanguages(['en']);
    const expected = [
      { fromMs: 0, codes: ['th'] },
      { fromMs: 20_000, codes: ['en'] },
    ];
    expect(mic.languages()).toEqual(expected);
    expect((await mic.stop()).languages).toEqual(expected);
  });

  it('keeps one object between changes and tells subscribers about each change', async () => {
    const mic = createFakeMicSource();
    await mic.start();
    const listener = vi.fn();
    mic.subscribe(listener);
    mic.setStatus(at(30_000));
    listener.mockClear();
    const before = mic.languages();
    expect(mic.languages()).toBe(before);
    mic.setLanguages(['en']);
    expect(listener).not.toHaveBeenCalled();
    expect(mic.languages()).toBe(before);
    mic.setLanguages(['de']);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(mic.languages()).not.toBe(before);
    expect(mic.languages()).toEqual([
      { fromMs: 0, codes: ['en'] },
      { fromMs: 30_000, codes: ['de'] },
    ]);
  });

  it('goes back to the defaults on a new start', async () => {
    const mic = createFakeMicSource();
    await mic.start();
    mic.setStatus(at(60_000));
    mic.setLanguages(['de']);
    await mic.stop();
    expect(mic.languages()).toEqual(mic.defaultSpans);
    await mic.start();
    expect(mic.languages()).toEqual([{ fromMs: 0, codes: ['en'] }]);
  });
});
