import { describe, expect, it } from 'vitest';
import { createFakePipeline } from '../../core/pipeline/fakePipeline';
import { createFakeRecordingsRepo } from '../../core/recordings/fakeRecordingsRepo';
import { createMicSource, MicPermissionError, toIsoWithOffset, type MicPorts } from './micSource';

function fakePorts(over: Partial<MicPorts> = {}): MicPorts & { removed: string[] } {
  const removed: string[] = [];
  return {
    removed,
    getPermission: async () => ({ granted: true, canAskAgain: true }),
    requestPermission: async () => ({ granted: true, canAskAgain: true }),
    startRecording: async () => undefined,
    pauseRecording: async () => undefined,
    resumeRecording: async () => undefined,
    stopRecording: async () => ({ uri: 'file:///cache/rec.m4a', durationMs: 4200 }),
    storeFile: async (_uri, id) => `file:///document/recordings/${id}.m4a`,
    removeFile: async (uri) => {
      removed.push(uri);
    },
    newId: () => 'uuid-1',
    now: () => new Date(2026, 11, 5, 7, 15, 0),
    ...over,
  };
}

describe('micSource', () => {
  it('captured audio shape', async () => {
    const repo = createFakeRecordingsRepo();
    const pipeline = createFakePipeline();
    const source = createMicSource(fakePorts(), { repo, pipeline });

    await source.start();
    const recording = await source.stop();

    const start = toIsoWithOffset(new Date(2026, 11, 5, 7, 15, 0));
    expect(start).toMatch(/^2026-12-05T07:15:00[+-]\d{2}:\d{2}$/);
    expect(recording).toMatchObject({
      sourceKind: 'mic',
      sourceName: 'Phone mic',
      externalId: 'uuid-1',
      recordedAt: start,
      durationMs: 4200,
      audioUri: 'file:///document/recordings/uuid-1.m4a',
      mimeType: 'audio/mp4',
      stage: 'queued',
      title: 'Phone mic · 5 Dec 07:15',
    });
    expect(pipeline.kicks).toBe(1);
  });

  it('start throws MicPermissionError when denied', async () => {
    const ports = fakePorts({
      getPermission: async () => ({ granted: false, canAskAgain: false }),
      requestPermission: async () => ({ granted: false, canAskAgain: false }),
    });
    const source = createMicSource(ports, {
      repo: createFakeRecordingsRepo(),
      pipeline: createFakePipeline(),
    });
    await expect(source.start()).rejects.toBeInstanceOf(MicPermissionError);
  });

  it('discard removes the file and adds nothing', async () => {
    const repo = createFakeRecordingsRepo();
    const ports = fakePorts();
    const source = createMicSource(ports, { repo, pipeline: createFakePipeline() });
    await source.start();
    await source.discard();
    expect(ports.removed).toEqual(['file:///cache/rec.m4a']);
    expect(await repo.list()).toEqual([]);
  });

  it('stop failure keeps the recording open and the file', async () => {
    let fail = true;
    const ports = fakePorts({
      stopRecording: async () => {
        if (fail) throw new Error('disk full');
        return { uri: 'file:///cache/rec.m4a', durationMs: 1 };
      },
    });
    const repo = createFakeRecordingsRepo();
    const source = createMicSource(ports, { repo, pipeline: createFakePipeline() });
    await source.start();
    await expect(source.stop()).rejects.toThrow('disk full');
    expect(ports.removed).toEqual([]);
    fail = false;
    await source.stop();
    expect(await repo.list()).toHaveLength(1);
  });

  it('a failed store or add after stop can be retried without losing the audio', async () => {
    let storeFails = true;
    let stopCalls = 0;
    const ports = fakePorts({
      stopRecording: async () => {
        stopCalls += 1;
        return { uri: 'file:///cache/rec.m4a', durationMs: 4200 };
      },
      storeFile: async (_uri, id) => {
        if (storeFails) throw new Error('no space');
        return `file:///document/recordings/${id}.m4a`;
      },
    });
    const repo = createFakeRecordingsRepo();
    const source = createMicSource(ports, { repo, pipeline: createFakePipeline() });
    await source.start();
    await expect(source.stop()).rejects.toThrow('no space');
    storeFails = false;
    const recording = await source.stop();
    expect(stopCalls).toBe(1);
    expect(recording.audioUri).toBe('file:///document/recordings/uuid-1.m4a');
    expect(await repo.list()).toHaveLength(1);
    await expect(source.stop()).rejects.toThrow('Not recording');
  });

  it('pause and resume go to the recorder, and need a started recording', async () => {
    const calls: string[] = [];
    const ports = fakePorts({
      pauseRecording: async () => void calls.push('pause'),
      resumeRecording: async () => void calls.push('resume'),
    });
    const source = createMicSource(ports, {
      repo: createFakeRecordingsRepo(),
      pipeline: createFakePipeline(),
    });
    await expect(source.pause()).rejects.toThrow('Not recording');

    await source.start();
    await source.pause();
    await source.resume();

    expect(calls).toEqual(['pause', 'resume']);
  });

  it('a typed title replaces the default and a blank one does not', async () => {
    const make = () =>
      createMicSource(fakePorts(), {
        repo: createFakeRecordingsRepo(),
        pipeline: createFakePipeline(),
      });
    const named = make();
    await named.start();
    expect((await named.stop({ title: ' Standup ' })).title).toBe('Standup');

    const blank = make();
    await blank.start();
    expect((await blank.stop({ title: '  ' })).title).toBe('Phone mic · 5 Dec 07:15');
  });
});
