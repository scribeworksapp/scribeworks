import { describe, expect, it } from 'vitest';
import { createMemoryRepo } from '../core/recordings/memoryRepo';
import type { WindowResult } from '../core/speakers/Diarizer';
import { createMemoryWindowStore } from '../core/speakers/memoryWindowStore';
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

const savedWindow: WindowResult = { index: 0, startMs: 0, endMs: 1000, turns: [], speakers: [] };

async function clean(patch: { audioUploaded: boolean; uploadedAt: string }, keepAudioDays: number) {
  const { repo, id } = await row(patch);
  const removed: string[] = [];
  const windows = createMemoryWindowStore();
  await windows.append(id, savedWindow);
  await cleanUpAudio((await repo.get(id))!, {
    repo,
    keepAudioDays,
    now: () => '2026-12-05T00:00:00Z',
    removeFile: async (uri) => void removed.push(uri),
    windows,
  });
  return { removed, after: (await repo.get(id))!, kept: await windows.load(id) };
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

  it('windows: clears the saved windows when the audio is removed, and keeps them with a kept file', async () => {
    const old = '2026-11-04T00:00:00Z';
    expect((await clean({ audioUploaded: true, uploadedAt: old }, 30)).kept).toEqual([]);
    expect((await clean({ audioUploaded: true, uploadedAt: old }, 90)).kept).toEqual([savedWindow]);
    expect((await clean({ audioUploaded: false, uploadedAt: old }, 30)).kept).toEqual([
      savedWindow,
    ]);
  });
});
