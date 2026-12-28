import { createFakeHeadStarts } from '../core/headStart/fakeHeadStarts';
import { createFakeAudioDecoder } from '../core/audio/fakeAudioDecoder';
import type { Stage } from '../core/pipeline/Pipeline';
import { createMemoryRepo } from '../core/recordings/memoryRepo';
import { createFakeSpeakerSettings } from '../core/speakers/fakeSpeakerSettings';
import { createMemoryWindowStore } from '../core/speakers/memoryWindowStore';
import { createFakeThermal } from '../core/transcribe/fakeThermal';
import {
  createFakeModelStore,
  createFakePowerPolicy,
  createFakeTranscriber,
} from '../core/transcribe/fakeTranscribe';
import { createFakeRecordingsApi, createFakeUploadSettings } from '../core/upload/fakeUpload';
import { createDiarizeStage } from '../speakers/diarizeStage';
import { createTranscribeStage } from '../transcribe/transcribeStage';
import { createUploadStage } from '../upload/uploadStage';
import type { SpeakerEngine } from '../core/speakers/SpeakerEngine';
import { createPipeline } from './pipeline';
import { createFakeVoicePrintStore } from '../core/voice/fakeVoicePrintStore';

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

// A phone whose binding does not load: the diarizer and embedder both say they are unavailable.
const noEngine: SpeakerEngine = {
  diarizer: {
    available: async () => false,
    diarizeWindow: async () => {
      throw new Error('unavailable');
    },
  },
  embedder: () => ({
    available: async () => false,
    embed: async () => {
      throw new Error('unavailable');
    },
  }),
};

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

  it('speakers: a new row is skipped when there is no engine, then transcribed and uploaded without a speakers block', async () => {
    const repo = createMemoryRepo({ now: () => '2026-12-06T00:00:00Z' });
    const power = createFakePowerPolicy();
    const thermal = createFakeThermal();
    const decoder = createFakeAudioDecoder();
    const windows = createMemoryWindowStore();
    const api = createFakeRecordingsApi();
    const settings = createFakeUploadSettings();
    const stages = [
      createDiarizeStage({
        headStarts: createFakeHeadStarts(),
        repo,
        decoder,
        engine: noEngine,
        windows,
        speakerModels: createFakeModelStore(),
        speakerSettings: createFakeSpeakerSettings(),
        power,
        thermal,
        voicePrints: createFakeVoicePrintStore(),
        deviceRamBytes: null,
      }),
      createTranscribeStage({
        windows,
        headStarts: createFakeHeadStarts(),
        transcriber: createFakeTranscriber(),
        decoder,
        models: createFakeModelStore(),
        power,
        thermal,
      }),
      createUploadStage({
        api,
        settings,
        phoneName: 'Pixel 9',
        networkAllowed: async () => true,
        sleep: async () => undefined,
        random: () => 1,
        removeFile: async () => undefined,
        windows,
        now: () => '2026-12-06T00:00:00Z',
      }),
    ];
    const pipeline = createPipeline({ repo, stages });
    const { recording } = await repo.add(newRow);
    expect(recording.speakers?.state).toBe('pending');

    pipeline.kick();
    await pipeline.idle();

    const row = await repo.get(recording.id);
    expect(row).toMatchObject({
      stage: 'uploaded',
      speakers: { state: 'skipped', where: 'server', reason: 'unavailable', tries: 0 },
    });
    expect(api.created).toHaveLength(1);
    expect(api.created[0]).not.toHaveProperty('speakers');
  });
});
