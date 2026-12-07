import { describe, expect, it } from 'vitest';
import { createMemoryRepo } from '../core/recordings/memoryRepo';
import { cleanUpAudio } from './audioHousekeeping';

async function row(patch: { audioUploaded: boolean; uploadedAt: string }) {
  const repo = createMemoryRepo();
  const { recording } = await repo.add({
    sourceKind: 'plaud',
    sourceName: 'Recorder',
    externalId: 'p1',
    title: 'T',
    recordedAt: '2026-11-01T00:00:00Z',
    durationMs: 1,
    audioUri: 'file:///a.ogg',
    mimeType: 'audio/ogg',
  });
  await repo.update(recording.id, { stage: 'uploaded', ...patch });
  return { repo, id: recording.id };
}

async function clean(patch: { audioUploaded: boolean; uploadedAt: string }, keepAudioDays: number) {
  const { repo, id } = await row(patch);
  const removed: string[] = [];
  await cleanUpAudio((await repo.get(id))!, {
    repo,
    keepAudioDays,
    now: () => '2026-12-05T00:00:00Z',
    removeFile: async (uri) => void removed.push(uri),
  });
  return { removed, after: (await repo.get(id))! };
}

describe('housekeeping', () => {
  it('removes audio after keep days only when uploaded', async () => {
    const old = '2026-11-04T00:00:00Z'; // 31 days ago
    const recent = '2026-11-20T00:00:00Z';

    const gone = await clean({ audioUploaded: true, uploadedAt: old }, 30);
    expect(gone.removed).toEqual(['file:///a.ogg']);
    expect(gone.after).toMatchObject({ audioUri: null, stage: 'uploaded' });
    expect(gone.after.deletedAt).toBeUndefined();

    expect((await clean({ audioUploaded: true, uploadedAt: recent }, 30)).removed).toEqual([]);
    expect((await clean({ audioUploaded: false, uploadedAt: old }, 30)).removed).toEqual([]);
    expect((await clean({ audioUploaded: true, uploadedAt: old }, 0)).removed).toEqual([]);
    expect((await clean({ audioUploaded: true, uploadedAt: old }, 90)).removed).toEqual([]);
    expect((await clean({ audioUploaded: true, uploadedAt: old }, 7)).removed).toHaveLength(1);
  });
});
