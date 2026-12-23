import { describe, expect, it } from 'vitest';
import { createFakeHeadStartRunner, createFakeHeadStarts } from './fakeHeadStarts';

describe('fake head starts', () => {
  it('rejects with an AbortError when the signal is already aborted, held or not', async () => {
    const fake = createFakeHeadStarts();
    const aborted = AbortSignal.abort();
    await expect(fake.finish('a', aborted)).rejects.toMatchObject({ name: 'AbortError' });
    fake.holdFinish();
    await expect(fake.finish('a', aborted)).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('rejects a held finish when the signal aborts', async () => {
    const fake = createFakeHeadStarts();
    fake.holdFinish();
    const controller = new AbortController();
    const finishing = fake.finish('a', controller.signal);
    controller.abort();
    await expect(finishing).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('the runner records its start and its stop, and still answers finish and clear', async () => {
    const runner = createFakeHeadStartRunner();
    const env = { platform: 'android' } as Parameters<typeof runner.start>[0];
    const stop = runner.start(env);
    expect(runner.started).toEqual([env]);
    expect(runner.stops).toBe(0);
    stop();
    expect(runner.stops).toBe(1);
    expect(await runner.finish('a', new AbortController().signal)).toBeNull();
    await runner.clear('a');
    expect(runner.clears).toEqual(['a']);
  });
});
