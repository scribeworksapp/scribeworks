import { describe, expect, it } from 'vitest';
import { createFakePendingNames } from '../core/speakers/fakePendingNames';
import { createFakeSpeakersApi } from '../core/speakers/fakeSpeakersApi';
import { ApiFailure } from '../core/upload/RecordingsApi';
import { flushPendingNames } from './flushPendingNames';

async function setup() {
  const speakers = createFakeSpeakersApi();
  const pendingNames = createFakePendingNames();
  await pendingNames.add({ serverId: 'r1', speakerId: 'speaker-1', name: 'A' });
  await pendingNames.add({ serverId: 'r1', speakerId: 'speaker-2', name: 'B' });
  await pendingNames.add({ serverId: 'r1', speakerId: 'speaker-3', name: 'C' });
  return { speakers, pendingNames };
}

const sent = (s: ReturnType<typeof createFakeSpeakersApi>) =>
  s.calls.map((c) => (c.args as string[])[2]);
const left = async (p: ReturnType<typeof createFakePendingNames>) =>
  (await p.list()).map((i) => i.name);

describe('flushPendingNames', () => {
  it('sends in order and removes each on success', async () => {
    const deps = await setup();

    await flushPendingNames(deps);

    expect(sent(deps.speakers)).toEqual(['A', 'B', 'C']);
    expect(await left(deps.pendingNames)).toEqual([]);
  });

  it('stops at the first offline failure and keeps the rest', async () => {
    const deps = await setup();
    let n = 0;
    const name = deps.speakers.name;
    deps.speakers.name = async (...args) => {
      if (++n === 2) throw new ApiFailure('offline');
      return name(...args);
    };

    await flushPendingNames(deps);

    expect(n).toBe(2);
    expect(await left(deps.pendingNames)).toEqual(['B', 'C']);
  });

  it.each([
    ['unauthorized', undefined],
    ['pending', 403],
    ['server', 503],
  ] as const)('stops and keeps everything on %s', async (kind, status) => {
    const deps = await setup();
    deps.speakers.failWith('name', new ApiFailure(kind, status));

    await flushPendingNames(deps);

    expect(deps.speakers.calls).toHaveLength(1);
    expect(await left(deps.pendingNames)).toEqual(['A', 'B', 'C']);
  });

  it('a 409 keeps the item for the next flush and carries on', async () => {
    const deps = await setup();
    let n = 0;
    const name = deps.speakers.name;
    deps.speakers.name = async (...args) => {
      if (++n === 1) throw new ApiFailure('client', 409, 'speakers_busy');
      return name(...args);
    };

    await flushPendingNames(deps);

    expect(n).toBe(3);
    expect(await left(deps.pendingNames)).toEqual(['A']);

    await flushPendingNames(deps);
    expect(await left(deps.pendingNames)).toEqual([]);
  });

  it.each([404, 400])('a %i drops the item and carries on', async (status) => {
    const deps = await setup();
    let n = 0;
    const name = deps.speakers.name;
    deps.speakers.name = async (...args) => {
      if (++n === 1) throw new ApiFailure('client', status);
      return name(...args);
    };

    await flushPendingNames(deps);

    expect(n).toBe(3);
    expect(await left(deps.pendingNames)).toEqual([]);
  });

  it('calls made while a flush runs share it', async () => {
    const deps = await setup();

    await Promise.all([flushPendingNames(deps), flushPendingNames(deps)]);

    expect(sent(deps.speakers)).toEqual(['A', 'B', 'C']);
  });

  it('keeps a name that was retyped while the old one was being sent', async () => {
    const deps = await setup();
    const name = deps.speakers.name;
    deps.speakers.name = async (serverId, speakerId, text) => {
      if (speakerId === 'speaker-1')
        await deps.pendingNames.add({ serverId: 'r1', speakerId: 'speaker-1', name: 'A2' });
      return name(serverId, speakerId, text);
    };

    await flushPendingNames(deps);

    expect(await left(deps.pendingNames)).toEqual(['A2']);
  });

  it('drops a refused name only if it was not retyped meanwhile', async () => {
    const deps = await setup();
    const name = deps.speakers.name;
    deps.speakers.name = async (serverId, speakerId, text) => {
      if (speakerId === 'speaker-2') {
        // Retyped while the old one was being sent: the newer name must stay.
        await deps.pendingNames.add({ serverId, speakerId, name: 'B2' });
        throw new ApiFailure('client', 400, 'invalid_request');
      }
      return name(serverId, speakerId, text);
    };

    await flushPendingNames(deps);

    expect(await left(deps.pendingNames)).toEqual(['B2']);
  });
});
