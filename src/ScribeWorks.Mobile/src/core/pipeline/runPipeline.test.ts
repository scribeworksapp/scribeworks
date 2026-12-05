import { describe, expect, it } from 'vitest';
import { createMemoryRepo } from '../recordings/memoryRepo';
import type { NewRecording } from '../recordings/RecordingsRepo';
import type { PipelineStage } from '../recordings/types';
import type { Stage } from './Pipeline';
import { createFakeTranscribeStage, createFakeUploadStage } from './fakeStages';
import { runPipeline } from './runPipeline';

let tick = 0;
function setup(stages: Stage[]) {
  const repo = createMemoryRepo({
    now: () => `2026-12-05T00:00:${String(tick++).padStart(2, '0')}Z`,
  });
  const controller = new AbortController();
  const pipeline = runPipeline(stages, {
    repo,
    signal: controller.signal,
    now: () => '2026-12-05T00:00:00Z',
  });
  return { repo, pipeline, controller };
}
function row(externalId: string, stage: PipelineStage = 'queued'): NewRecording {
  return {
    sourceKind: 'mic',
    sourceName: 'Phone mic',
    externalId,
    title: externalId,
    recordedAt: '2026-12-05T07:15:00+07:00',
    durationMs: 1000,
    audioUri: 'file:///a.m4a',
    mimeType: 'audio/mp4',
    stage,
  };
}

describe('pipeline', () => {
  it('runs stages in order', async () => {
    const order: string[] = [];
    const record = (stage: Stage): Stage => ({
      ...stage,
      run: async (rec, ctx) => {
        order.push(`${stage.name}:${rec.externalId}`);
        await stage.run(rec, ctx);
      },
    });
    const { repo, pipeline } = setup([
      record(createFakeTranscribeStage()),
      record(createFakeUploadStage()),
    ]);
    await repo.add(row('a'));
    await repo.add(row('b'));

    pipeline.kick();
    await pipeline.idle();

    expect(order).toEqual(['transcribe:a', 'transcribe:b', 'upload:a', 'upload:b']);
    expect((await repo.list()).map((r) => r.stage)).toEqual(['uploaded', 'uploaded']);
  });

  it('failure marks failed with stage', async () => {
    const boom: Stage = {
      ...createFakeTranscribeStage(),
      run: async () => {
        throw new Error('model missing');
      },
    };
    const { repo, pipeline } = setup([boom, createFakeUploadStage()]);
    const { recording } = await repo.add(row('a'));
    await repo.add(row('b', 'transcribed'));

    pipeline.kick();
    await pipeline.idle();

    expect(await repo.get(recording.id)).toMatchObject({
      stage: 'failed',
      error: { stage: 'transcribe', message: 'model missing' },
    });
    expect((await repo.list()).filter((r) => r.stage === 'uploaded')).toHaveLength(1);
  });

  it('resume returns interrupted rows', async () => {
    const { repo, pipeline } = setup([]);
    const t = await repo.add(row('t', 'transcribing'));
    const u = await repo.add(row('u', 'uploading'));
    const q = await repo.add(row('q', 'queued'));

    await pipeline.resume();
    await pipeline.idle();

    expect((await repo.get(t.recording.id))?.stage).toBe('queued');
    expect((await repo.get(u.recording.id))?.stage).toBe('transcribed');
    expect((await repo.get(q.recording.id))?.stage).toBe('queued');
  });

  it('transcribe stage picks up paused_battery', async () => {
    const { repo, pipeline } = setup([createFakeTranscribeStage()]);
    const { recording } = await repo.add(row('p', 'paused_battery'));

    pipeline.kick();
    await pipeline.idle();

    expect((await repo.get(recording.id))?.stage).toBe('transcribed');
  });

  it('runs a stage once per kick on a row it leaves where it was', async () => {
    let runs = 0;
    const paused: Stage = {
      ...createFakeTranscribeStage(),
      run: async (rec, { repo }) => {
        runs++;
        await repo.update(rec.id, { stage: 'paused_battery' });
      },
    };
    const { repo, pipeline } = setup([paused]);
    await repo.add(row('a'));

    pipeline.kick();
    await pipeline.idle();
    expect(runs).toBe(1);
    pipeline.kick();
    await pipeline.idle();
    expect(runs).toBe(2);
  });

  it('stops on abort without marking the row failed', async () => {
    const { repo, pipeline, controller } = setup([]);
    const stage: Stage = {
      ...createFakeTranscribeStage(),
      run: async (_rec, { signal }) => {
        controller.abort();
        signal.throwIfAborted();
      },
    };
    const aborting = runPipeline([stage], { repo, signal: controller.signal, now: () => '' });
    const { recording } = await repo.add(row('a'));
    await repo.add(row('b'));

    aborting.kick();
    await aborting.idle();

    expect((await repo.get(recording.id))?.stage).toBe('queued');
    expect(pipeline).toBeDefined();
  });

  it('a kick during a run runs again', async () => {
    const { repo, pipeline } = setup([createFakeTranscribeStage()]);
    await repo.add(row('a'));
    pipeline.kick();
    await repo.add(row('late'));
    pipeline.kick();
    await pipeline.idle();

    expect((await repo.list()).map((r) => r.stage)).toEqual(['transcribed', 'transcribed']);
  });
});
