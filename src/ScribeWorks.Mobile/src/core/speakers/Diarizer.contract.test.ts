import { describe, expect, it } from 'vitest';
import { diarizerContract } from './Diarizer.contract';
import { createFakeDiarizer } from './fakeDiarizer';

describe('fake diarizer', () => {
  it('passes the Diarizer contract', async () => {
    expect(await diarizerContract((results) => createFakeDiarizer(results))).toEqual([]);
  });

  it('fails on the tries it is told to', async () => {
    const fake = createFakeDiarizer([], { failOnTries: [2] });
    const call = () =>
      fake.diarizeWindow(
        { index: 0, startMs: 0, endMs: 1, chunks: [] as never },
        { models: { id: 'm', files: {} }, threshold: 0.5, threads: 1 },
        () => undefined,
        new AbortController().signal,
      );
    await expect(call()).rejects.toThrow('No scripted result');
    await expect(call()).rejects.toThrow('failed on try 2');
    expect(fake.calls).toBe(2);
  });
});
