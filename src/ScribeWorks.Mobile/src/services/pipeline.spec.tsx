import type { Stage } from '../core/pipeline/Pipeline';
import { createMemoryRepo } from '../core/recordings/memoryRepo';
import { createPipeline } from './pipeline';

function setup(stages: Stage[]) {
  const repo = createMemoryRepo({ now: () => '2026-12-06T00:00:00Z' });
  return { repo, pipeline: createPipeline({ repo, stages }) };
}

const newRow = {
  sourceKind: 'mic',
  sourceName: 'Phone mic',
  externalId: 'a',
  title: 'a',
  recordedAt: '2026-12-06T07:15:00+07:00',
  durationMs: 1000,
  audioUri: 'file:///a.m4a',
  mimeType: 'audio/mp4',
  stage: 'queued',
} as const;

describe('HostedPipeline', () => {
  it('pipeline_IdleResolvesAfterDrain', async () => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    const stage: Stage = {
      name: 'hold',
      accepts: (rec) => rec.stage === 'queued',
      run: async (rec, { repo }) => {
        await held;
        await repo.update(rec.id, { stage: 'uploaded' });
      },
    };
    const { repo, pipeline } = setup([stage]);
    const { recording } = await repo.add(newRow);
    const { id } = recording;

    pipeline.kick();
    let settled = false;
    const idle = pipeline.idle().then(() => {
      settled = true;
    });
    await new Promise((resolve) => setImmediate(resolve));
    expect(settled).toBe(false);

    release();
    await idle;

    expect(settled).toBe(true);
    expect((await repo.get(id))?.stage).toBe('uploaded');
  });

  it('idle resolves at once when nothing is running', async () => {
    const { pipeline } = setup([]);

    await expect(pipeline.idle()).resolves.toBeUndefined();
  });

  it('pipeline_StopDeactivates', async () => {
    let started: () => void = () => undefined;
    const running = new Promise<void>((resolve) => (started = resolve));
    const runs: string[] = [];
    const stage: Stage = {
      name: 'hold',
      accepts: (rec) => rec.stage === 'queued',
      run: (rec, { signal }) =>
        new Promise<void>((_resolve, reject) => {
          runs.push(rec.externalId);
          started();
          signal.addEventListener('abort', () => reject(new Error('stopped')));
        }),
    };
    const { repo, pipeline } = setup([stage]);
    const { recording } = await repo.add(newRow);
    pipeline.kick();
    await running;

    await pipeline.stop();

    // The stage was aborted and the row left where it was.
    expect((await repo.get(recording.id))?.stage).toBe('queued');
    // Inactive: a kick runs no stage until setActive(true).
    pipeline.kick();
    await pipeline.idle();
    expect(runs).toEqual(['a']);
    pipeline.setActive(true);
    pipeline.kick();
    await new Promise((resolve) => setImmediate(resolve));
    expect(runs).toEqual(['a', 'a']);
    await pipeline.stop();
  });

  it('pipeline_KickDuringStopDoesNotRunAgain', async () => {
    let started: () => void = () => undefined;
    const running = new Promise<void>((resolve) => (started = resolve));
    let runs = 0;
    const stage: Stage = {
      name: 'hold',
      accepts: (rec) => rec.stage === 'queued',
      run: (_rec, { signal }) =>
        new Promise<void>((_resolve, reject) => {
          runs++;
          started();
          signal.addEventListener('abort', () => reject(new Error('stopped')));
        }),
    };
    const { repo, pipeline } = setup([stage]);
    await repo.add(newRow);
    pipeline.kick();
    await running;

    const stopped = pipeline.stop();
    pipeline.kick();
    await expect(stopped).resolves.toBeUndefined();
    await new Promise((resolve) => setImmediate(resolve));

    expect(runs).toBe(1);
  });
});
