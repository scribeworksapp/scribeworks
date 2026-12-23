import { describe, expect, it } from 'vitest';
import { createFakeHeadStarts } from '../../core/headStart/fakeHeadStarts';
import { createMemoryWindowStore } from '../../core/speakers/memoryWindowStore';
import { discardRecordingData } from './discardRecordingData';

const rec = { id: 'row-1', externalId: 'native-1', audioUri: 'file:///documents/recordings/a.m4a' };

async function setup() {
  const headStarts = createFakeHeadStarts();
  const speakerWindows = createMemoryWindowStore();
  await speakerWindows.append('row-1', {
    index: 0,
    startMs: 0,
    endMs: 1000,
    turns: [],
    speakers: [],
  });
  const deleted: string[] = [];
  const deps = { deleteFile: (uri: string) => void deleted.push(uri), speakerWindows, headStarts };
  return { headStarts, speakerWindows, deleted, deps };
}

describe('discardRecordingData', () => {
  it('Delete_ClearsTheHeadStart: clears it by the native id, with the file and the windows', async () => {
    const { deps, headStarts, speakerWindows, deleted } = await setup();
    expect(await speakerWindows.load('row-1')).toHaveLength(1);
    await discardRecordingData(deps, rec);
    expect(headStarts.clears).toEqual(['native-1']);
    expect(deleted).toEqual([rec.audioUri]);
    expect(await speakerWindows.load('row-1')).toEqual([]);
  });

  it('skips the file when the row has none, and still clears the head start', async () => {
    const { deps, headStarts, deleted } = await setup();
    await discardRecordingData(deps, { ...rec, audioUri: null });
    expect(deleted).toEqual([]);
    expect(headStarts.clears).toEqual(['native-1']);
  });
});
