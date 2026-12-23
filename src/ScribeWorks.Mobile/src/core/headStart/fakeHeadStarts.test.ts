import { describe, expect, it } from 'vitest';
import { createFakeHeadStarts } from './fakeHeadStarts';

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
});
