import { describe, expect, it } from 'vitest';
import type { PendingName } from '../core/speakers/PendingNames';
import { createStoredPendingNames } from './storedPendingNames';

function portOver(initial: PendingName[] | null = null) {
  let saved = initial;
  return {
    port: {
      load: async () => saved,
      save: async (items: PendingName[]) => void (saved = items),
    },
    saved: () => saved,
  };
}

describe('storedPendingNames', () => {
  it('survives a restart', async () => {
    const { port } = portOver();
    const first = createStoredPendingNames(port);
    await first.add({ serverId: 'r1', speakerId: 's1', name: 'Ines' });
    await first.add({ serverId: 'r1', speakerId: 's2', name: 'Jo' });
    await first.remove({ serverId: 'r1', speakerId: 's2' });

    const second = createStoredPendingNames(port);
    await second.ready;

    expect(await second.list()).toEqual([{ serverId: 'r1', speakerId: 's1', name: 'Ines' }]);
  });

  it('a second name for the same speaker replaces the first', async () => {
    const { port, saved } = portOver();
    const names = createStoredPendingNames(port);

    await names.add({ serverId: 'r1', speakerId: 's1', name: 'Ines' });
    await names.add({ serverId: 'r1', speakerId: 's2', name: 'Jo' });
    await names.add({ serverId: 'r1', speakerId: 's1', name: 'Inés' });

    expect(await names.list()).toEqual([
      { serverId: 'r1', speakerId: 's2', name: 'Jo' },
      { serverId: 'r1', speakerId: 's1', name: 'Inés' },
    ]);
    expect(saved()).toHaveLength(2);
  });

  it('tells subscribers when a name is added or removed, and not when nothing changed', async () => {
    const names = createStoredPendingNames(portOver().port);
    let notified = 0;
    const stop = names.subscribe(() => notified++);

    await names.add({ serverId: 'r1', speakerId: 's1', name: 'Ines' });
    await names.remove({ serverId: 'r1', speakerId: 's1' });
    await names.remove({ serverId: 'r1', speakerId: 's1' });
    stop();
    await names.add({ serverId: 'r1', speakerId: 's1', name: 'Ines' });

    expect(notified).toBe(2);
  });
});
