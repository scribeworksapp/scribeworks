import { describe, expect, it } from 'vitest';
import { createMemoryRepo } from './memoryRepo';
import { takeServerTitles } from './serverTitles';

async function uploaded(title: string) {
  const repo = createMemoryRepo();
  const { recording } = await repo.add({
    sourceKind: 'mic',
    sourceName: 'Phone mic',
    externalId: 'a',
    title,
    recordedAt: '2026-12-18T11:32:00+07:00',
    durationMs: 1000,
    audioUri: null,
    mimeType: 'audio/mp4',
  });
  await repo.update(recording.id, { serverId: 'srv-1' });
  const look = (serverTitle: string) =>
    takeServerTitles(repo, { listMine: async () => [{ id: 'srv-1', title: serverTitle }] });
  const titleNow = async () => (await repo.get(recording.id))?.title;
  return { repo, id: recording.id, look, titleNow };
}

const automatic = 'Phone mic · 18 Dec 11:32';

describe('takeServerTitles', () => {
  it('an automatic name takes the server name, and follows later renames', async () => {
    const { look, titleNow } = await uploaded(automatic);
    await look(automatic);
    expect(await titleNow()).toBe(automatic);
    await look('Launch dates');
    expect(await titleNow()).toBe('Launch dates');
    await look('Launch dates, final');
    expect(await titleNow()).toBe('Launch dates, final');
  });

  it('a name given on the phone after the upload stays', async () => {
    const { repo, id, look, titleNow } = await uploaded(automatic);
    await look('Launch dates');
    await repo.rename(id, 'My own name');
    await look('Launch dates, final');
    expect(await titleNow()).toBe('My own name');
  });

  it('a typed name the phone never compared before stays', async () => {
    const { look, titleNow } = await uploaded('My own name');
    await look('Launch dates');
    expect(await titleNow()).toBe('My own name');
  });

  it('a name uploaded from the phone follows a rename on the web', async () => {
    const { look, titleNow } = await uploaded('Voice note.m4a');
    await look('Voice note.m4a');
    await look('Supplier call');
    expect(await titleNow()).toBe('Supplier call');
  });

  it('writes nothing when nothing changed, or when the server has no such recording', async () => {
    const { repo, look } = await uploaded(automatic);
    await look('Launch dates');
    let writes = 0;
    repo.subscribe(() => writes++);
    await look('Launch dates');
    await takeServerTitles(repo, { listMine: async () => [] });
    expect(writes).toBe(0);
  });
});
