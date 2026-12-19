import { describe, expect, it } from 'vitest';
import { diarizeAccepts } from '../speakers/speakerState';
import { createMemoryRepo } from '../recordings/memoryRepo';
import { rowWithSpeakers } from '../recordings/speakerRows.fixture';
import type { LocalRecording, PipelineStage, TranscribeOn } from '../recordings/types';
import { createFakeTranscribeStage, createFakeUploadStage } from './fakeStages';
import { serverAccepts, transcribeAccepts, uploadAccepts } from './Pipeline';
import { runPipeline } from './runPipeline';

const transcribeOn: TranscribeOn = {
  where: 'server',
  model: 'local/whisper-large-v3-turbo-int8',
  modelLabel: 'Whisper large-v3-turbo · int8',
};
const onServer = (stage: PipelineStage): LocalRecording => ({
  ...rowWithSpeakers('pending', { stage }),
  transcribeOn,
});
const phone = (stage: PipelineStage): LocalRecording => rowWithSpeakers('pending', { stage });

describe('accept rules for rows the server transcribes', () => {
  it('transcribe and diarize refuse a row with transcribeOn, and take the same row without it', () => {
    for (const stage of ['queued', 'paused_battery', 'paused_hot'] as const) {
      expect(transcribeAccepts(phone(stage))).toBe(true);
      expect(diarizeAccepts(phone(stage))).toBe(true);
      expect(transcribeAccepts(onServer(stage))).toBe(false);
      expect(diarizeAccepts(onServer(stage))).toBe(false);
    }
  });

  it('upload takes a queued row with transcribeOn, and every row it always took', () => {
    expect(uploadAccepts(onServer('queued'))).toBe(true);
    expect(uploadAccepts(phone('queued'))).toBe(false);
    for (const stage of ['transcribed', 'waiting_network', 'waiting_approval'] as const)
      expect(uploadAccepts(phone(stage))).toBe(true);
    for (const stage of ['copying', 'transcribing', 'uploaded', 'on_server', 'failed'] as const)
      expect(uploadAccepts(phone(stage))).toBe(false);
  });

  it('serverAccepts takes an on_server row, and respects checkAfter', () => {
    const waiting = (checkAfter?: number): LocalRecording => ({
      ...onServer('on_server'),
      server: { state: 'running', progressPct: 10, ...(checkAfter ? { checkAfter } : {}) },
    });
    expect(serverAccepts(onServer('on_server'), 1000)).toBe(true);
    expect(serverAccepts(waiting(), 1000)).toBe(true);
    expect(serverAccepts(waiting(2000), 1000)).toBe(false);
    expect(serverAccepts(waiting(1000), 1000)).toBe(true);
    expect(serverAccepts(onServer('uploaded'), 1000)).toBe(false);
  });
});

describe('the pipeline with a row the server transcribes', () => {
  function setup() {
    const repo = createMemoryRepo();
    const pipeline = runPipeline([createFakeTranscribeStage(), createFakeUploadStage()], {
      repo,
      signal: new AbortController().signal,
      now: () => '2026-12-05T00:00:00Z',
    });
    return { repo, pipeline };
  }
  const input = (externalId: string, over: Partial<{ transcribeOn: TranscribeOn }> = {}) => ({
    sourceKind: 'mic' as const,
    sourceName: 'Phone mic',
    externalId,
    title: externalId,
    recordedAt: '2026-12-05T07:15:00+07:00',
    durationMs: 1000,
    audioUri: 'file:///a.m4a',
    mimeType: 'audio/mp4',
    ...over,
  });

  it('a queued row with transcribeOn goes to the upload stage, never transcribe', async () => {
    const { repo, pipeline } = setup();
    const { recording } = await repo.add(input('a', { transcribeOn }));
    const steps: string[] = [];
    repo.subscribe(() => void repo.get(recording.id).then((r) => steps.push(r?.stage ?? '')));

    pipeline.kick();
    await pipeline.idle();

    expect((await repo.get(recording.id))?.stage).toBe('uploaded');
    expect(steps).not.toContain('transcribed');
  });

  it('an interrupted upload of such a row resumes as queued; a phone row resumes as transcribed', async () => {
    const { repo, pipeline } = setup();
    const server = (await repo.add(input('a', { transcribeOn }))).recording;
    const plain = (await repo.add(input('b'))).recording;
    await repo.update(server.id, { stage: 'uploading', progress: 0.5 });
    await repo.update(plain.id, { stage: 'uploading', progress: 0.5 });
    // Stages that run are not wanted here: only the reset.
    const reset = runPipeline([], {
      repo,
      signal: new AbortController().signal,
      now: () => '2026-12-05T00:00:00Z',
    });

    await reset.resume();
    await pipeline.idle();

    expect(await repo.get(server.id)).toMatchObject({ stage: 'queued', progress: 0 });
    expect(await repo.get(plain.id)).toMatchObject({ stage: 'transcribed', progress: 0 });
  });
});
