import { describe, expect, it } from 'vitest';
import { createMemoryRepo } from '../core/recordings/memoryRepo';
import type { ServerTitle } from '../core/upload/RecordingsApi';
import type { AppStateNow } from './startLive';
import { startTitleSync } from './startTitleSync';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

async function start(listMine: () => Promise<ServerTitle[]>) {
  const repo = createMemoryRepo();
  const { recording } = await repo.add({
    sourceKind: 'mic',
    sourceName: 'Phone mic',
    externalId: 'a',
    title: 'Phone mic · 18 Dec 11:32',
    recordedAt: '2026-12-18T11:32:00+07:00',
    durationMs: 1000,
    audioUri: null,
    mimeType: 'audio/mp4',
  });
  await repo.update(recording.id, { serverId: 'srv-1' });
  let change: (state: string) => void = () => undefined;
  const appState = {
    addEventListener: (_: 'change', listener: (state: string) => void) => {
      change = listener;
      return { remove: () => (change = () => undefined) };
    },
  } as unknown as AppStateNow;
  const sync = startTitleSync(repo, { listMine }, appState);
  return { sync, goTo: (state: string) => change(state) };
}

describe('startTitleSync', () => {
  it('reads at the start and on each foreground, also after a failed read, until stopped', async () => {
    let reads = 0;
    const { sync, goTo } = await start(async () => {
      reads++;
      throw new Error('offline');
    });
    await flush();
    expect(reads).toBe(1);
    goTo('background');
    goTo('active');
    await flush();
    expect(reads).toBe(2);
    sync.stop();
    goTo('active');
    await flush();
    expect(reads).toBe(2);
  });

  it('events during a read share one read after it', async () => {
    const waiting: ((rows: ServerTitle[]) => void)[] = [];
    const { sync } = await start(() => new Promise((resolve) => waiting.push(resolve)));
    for (let i = 0; i < 3; i++) sync.recordingChanged('srv-1');
    await flush();
    expect(waiting).toHaveLength(1);
    waiting[0]([]);
    await flush();
    expect(waiting).toHaveLength(2);
    waiting[1]([]);
    await flush();
    expect(waiting).toHaveLength(2);
  });
});
